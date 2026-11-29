-- Read-only CRM data for the role-gated BSD activity strip in Nexus.
create or replace function nexus_metrics.activity_strip(
  p_kind text,
  p_as_of timestamptz,
  p_offset integer
) returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  with period as (
    select least(p_as_of, date_trunc('milliseconds', now())) as until_at
  ), vip as (
    select s.id::text as id, s.created_at as activity_at,
      jsonb_build_object(
        'name', concat_ws(' ', nullif(s.first_name,''), nullif(s.last_name,'')),
        'phone', s.phone, 'email', s.email, 'source', coalesce(s.signup_channel, s.source)
      ) as details
    from public.business_alert_subscribers s cross join period p
    where p_kind in ('summary','vip') and s.is_test is not true
      and s.archived_at is null and s.status = 'active' and s.created_at < p.until_at
  ), valuation as (
    select distinct on (coalesce(v.visitor_key, v.id::text))
      v.id::text as id, v.created_at as activity_at,
      jsonb_build_object(
        'name', v.contact_name, 'phone', v.contact_phone, 'email', v.contact_email,
        'request_number', v.request_number, 'sector', coalesce(v.sector_label, v.sector),
        'value_low', v.value_low, 'value_high', v.value_high,
        'attempts', count(*) over (partition by coalesce(v.visitor_key, v.id::text))
      ) as details
    from public.valuation_requests v cross join period p
    where p_kind in ('summary','valuation') and v.is_test is not true
      and v.is_archived is not true and v.created_at < p.until_at
    order by coalesce(v.visitor_key, v.id::text), v.created_at desc, v.id desc
  ), portal as (
    select s.account_id::text as id, max(coalesce(s.last_activity_at, s.created_at)) as activity_at,
      jsonb_build_object(
        'name', b.owner_name, 'phone', b.owner_phone, 'business', b.internal_name,
        'business_number', b.business_number, 'sessions', count(*)
      ) as details
    from public.seller_portal_sessions s
    join public.seller_portal_accounts a on a.id = s.account_id
    left join public.businesses b on b.id = a.business_id
    cross join period p
    where p_kind in ('summary','portal') and s.preview is not true
      and coalesce(s.last_activity_at, s.created_at) >= p.until_at - interval '168 hours'
      and coalesce(s.last_activity_at, s.created_at) < p.until_at
    group by s.account_id, b.id
  ), site as (
    select distinct on (e.session_id) e.session_id as id, e.created_at as activity_at,
      jsonb_build_object(
        'source', coalesce(nullif(e.metadata->>'utm_source',''), nullif(e.referrer_host,'')),
        'path', e.page_path, 'device', e.device_type
      ) as details
    from public.site_analytics_events e cross join period p
    where p_kind in ('summary','site') and e.session_id is not null
      and e.created_at >= p.until_at - interval '168 hours' and e.created_at < p.until_at
    order by e.session_id, e.created_at, e.id
  ), leads as (
    select l.id::text as id, l.created_at as activity_at,
      jsonb_build_object(
        'name', coalesce(nullif(l.full_name,''), concat_ws(' ', l.first_name, l.last_name)),
        'phone', l.phone, 'email', l.email, 'source', l.source, 'status', l.status
      ) as details
    from public.leads l cross join period p
    where p_kind in ('summary','leads')
      and l.created_at >= p.until_at - interval '168 hours' and l.created_at < p.until_at
  ), metrics as (
    select 'vip' as kind, * from vip
    union all select 'valuation', * from valuation
    union all select 'portal', * from portal
    union all select 'site', * from site
    union all select 'leads', * from leads
  )
  select jsonb_build_object('as_of', p.until_at, 'from', p.until_at - interval '168 hours') ||
    case when p_kind = 'summary' then jsonb_build_object(
      'counts', (select jsonb_build_object(
        'vip', count(*) filter (where kind = 'vip'),
        'valuation', count(*) filter (where kind = 'valuation'),
        'portal', count(*) filter (where kind = 'portal'),
        'site', count(*) filter (where kind = 'site'),
        'leads', count(*) filter (where kind = 'leads')
      ) from metrics)
    ) else jsonb_build_object(
      'total', (select count(*) from metrics),
      'rows', (select coalesce(jsonb_agg(details || jsonb_build_object('activity_at', activity_at)
          order by activity_at desc, id), '[]'::jsonb)
        from (select id, activity_at, details from metrics order by activity_at desc, id
          limit 50 offset greatest(p_offset, 0)) as page)
    ) end
  from period p;
$$;

revoke all on function nexus_metrics.activity_strip(text,timestamptz,integer)
  from public, anon, authenticated;
grant execute on function nexus_metrics.activity_strip(text,timestamptz,integer)
  to finance_reader;
