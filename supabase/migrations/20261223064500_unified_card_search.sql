-- Read-only shared search across Connect360 and BSD Real Estate.
-- Reuses CRM matching, RLS, list membership and canonical record IDs.
create or replace function public.bsd_unified_search(p_q text, p_limit integer default 40)
returns table(kind text, id uuid, title text, subtitle text, badge text, extra_badge text,
  is_archived boolean, href text, rank integer, updated_at timestamptz, location text,
  linked jsonb, fuzzy boolean, matched_in text, presence jsonb, division text)
language sql stable security invoker set search_path to 'pg_catalog', 'public' as $$
with
params as (
  select left(btrim(coalesce(p_q,'')),120) q,
    public.crm_search_norm(left(btrim(coalesce(p_q,'')),120)) qn,
    public.crm_search_words(left(btrim(coalesce(p_q,'')),120)) toks,
    public.crm_search_phrases(left(btrim(coalesce(p_q,'')),120)) phr,
    greatest(1,least(coalesce(p_limit,40),300)) lim
),
crm0 as materialized (
  select s.* from params p cross join lateral public.crm_global_search(p.q,p.lim) s
),
-- On converting a seller, the source lead and actual business may share the UUID.
-- Match on the explicit foreign key or that UUID, not just a name or similar phone.
promoted as (
  select 'business'::text kind,b.id,
    coalesce(nullif(b.internal_name,''),nullif(b.anon_display_name,''),'עסק') title,
    concat_ws(' · ',nullif(b.business_number,''),nullif(b.owner_name,''),nullif(b.owner_phone,''),nullif(b.city,'')) subtitle,
    'עסק'::text badge,'כרטיס העסק של בעל העסק'::text extra_badge,
    coalesce(b.is_archived,false) is_archived,'businesses.html?open='||b.id::text href,
    s.rank+1 rank,coalesce(b.updated_at,b.created_at) updated_at,
    'כרטיס עסק · '||public.crm_search_biz_place(b) location,
    s.linked,s.fuzzy,'לפי בעל העסק'::text matched_in
  from crm0 s
  join public.leads l on s.kind='lead' and l.id=s.id and l.type::text='seller'
  join public.businesses b on (b.seller_id=l.id or b.id=l.id)
  where not coalesce(l.is_archived,false) and not coalesce(b.is_archived,false)
    and not coalesce(b.is_test,false)
    and s.location like '%לא מוצג באף רשימה%'
),
-- BR reference codes were added after CRM search v4.
broker_codes as (
  select 'broker'::text kind,b.id,coalesce(nullif(b.full_name,''),'מתווך') title,
    concat_ws(' · ',b.reference_code,b.phone,b.office_name) subtitle,
    'מתווך'::text badge,null::text extra_badge,coalesce(b.is_archived,false) is_archived,
    'brokers.html?open='||b.id::text href,110 rank,coalesce(b.updated_at,b.created_at) updated_at,
    'כרטיס מתווך · מסך המתווכים'::text location,null::jsonb linked,false fuzzy,'בקוד מתווך'::text matched_in
  from public.brokers b cross join params p
  where length(p.q)>=2 and upper(b.reference_code)=upper(p.q)
    and auth.uid() is not null and exists(select 1 from public.profiles f where f.id=auth.uid() and f.status='active')
),
crm as (
  select distinct on (c.kind,c.id) c.*
  from (
    select s.* from crm0 s where not (s.kind='lead' and exists(
      select 1 from public.businesses b join public.leads l on l.id=s.id and l.type::text='seller'
      where (b.seller_id=l.id or b.id=l.id) and not coalesce(b.is_archived,false)
        and not coalesce(b.is_test,false) and not coalesce(l.is_archived,false)
        and s.location like '%לא מוצג באף רשימה%'))
    union all select * from promoted
    union all select * from broker_codes
  ) c order by c.kind,c.id,c.fuzzy asc,c.rank desc
),
crm_details as (
  select c.kind,c.id,c.title,c.subtitle,c.badge,c.extra_badge,c.is_archived,c.href,c.rank,c.updated_at,
    c.location,
    coalesce((select jsonb_agg(distinct j) from (
      select value j from jsonb_array_elements(coalesce(c.linked,'[]'::jsonb)) as v(value)
      union all
      select jsonb_build_object('kind','lead','title',coalesce(nullif(l.full_name,''),'ליד'),
        'href',(public.crm_search_lead_place(l)->>'page')||'?open='||l.id::text,
        'where',public.crm_search_lead_card(l)||' · '||(public.crm_search_lead_place(l)->>'place'))
      from public.leads l
      where c.kind in ('lead','business') and not coalesce(l.is_test,false)
        and not (c.kind='lead' and l.id=c.id)
        and (l.id=c.id or l.id=b0.seller_id or
          (length(ph.d)>=9 and ph.d in (public.crm_search_digits(l.phone),public.crm_search_digits(l.phone2))))
      union all
      select jsonb_build_object('kind','business','title',coalesce(nullif(b.internal_name,''),'עסק'),
        'href','businesses.html?open='||b.id::text,'where','כרטיס עסק · '||public.crm_search_biz_place(b))
      from public.businesses b
      where c.kind in ('lead','business') and not coalesce(b.is_test,false)
        and not (c.kind='business' and b.id=c.id)
        and (b.id=c.id or b.seller_id=c.id or (b0.seller_id is not null and b.seller_id=b0.seller_id) or
          (length(ph.d)>=9 and public.crm_search_digits(b.owner_phone)=ph.d))
    ) rel),'[]'::jsonb) linked,c.fuzzy,c.matched_in,
    case when c.kind in ('lead','business') then jsonb_build_object(
      'business',exists(select 1 from public.businesses b where not coalesce(b.is_test,false) and not coalesce(b.is_archived,false)
        and (b.id=c.id or b.seller_id=c.id or (b0.seller_id is not null and b.seller_id=b0.seller_id) or
          (length(ph.d)>=9 and public.crm_search_digits(b.owner_phone)=ph.d))),
      'buyer',exists(select 1 from public.leads l where not coalesce(l.is_test,false) and not coalesce(l.is_archived,false)
        and (l.id=c.id or l.id=b0.seller_id or (length(ph.d)>=9 and ph.d in (public.crm_search_digits(l.phone),public.crm_search_digits(l.phone2))))
        and (public.crm_search_lead_place(l)->>'place') like '%רשימת הקונים%'),
      'lead',exists(select 1 from public.leads l where not coalesce(l.is_test,false) and not coalesce(l.is_archived,false)
        and (l.id=c.id or l.id=b0.seller_id or (length(ph.d)>=9 and ph.d in (public.crm_search_digits(l.phone),public.crm_search_digits(l.phone2))))
        and (public.crm_search_lead_place(l)->>'place') like '%מסך הלידים%')
    ) end presence,'crm'::text division
  from crm c
  left join public.leads l0 on c.kind='lead' and l0.id=c.id
  left join public.businesses b0 on c.kind='business' and b0.id=c.id
  cross join lateral (select public.crm_search_digits(coalesce(nullif(l0.phone,''),b0.owner_phone,'')) d) ph
),
estate_rows as (
  select r.*,p.q,p.qn,p.toks,p.phr,
    public.crm_search_norm(concat_ws(' ',r.title,r.reference_code,r.payload::text,parent.title,parent.reference_code,
      (select string_agg(concat_ws(' ',ch.title,ch.payload::text),' ') from public.estate_records ch
        where ch.asset_id=r.id and not ch.archived and ch.kind in ('research','referral','evidence')),
      (select string_agg(concat_ws(' ',b.full_name,b.reference_code,b.phone),' ') from public.brokers b
        where b.id::text=r.payload->>'agentId'))) hay
  from params p cross join public.estate_records r
  left join public.estate_records parent on parent.id=r.asset_id and not parent.archived
  where length(p.q)>=2 and not r.archived and r.kind not in ('research','referral','activity','agent')
    and public.estate_access() in ('admin','edit','read')
),
estate as (
  select ('estate_'||r.kind)::text kind,r.id,concat_ws(' · ',nullif(r.reference_code,''),r.title) title,
    concat_ws(' · ',nullif(r.payload->>'city',''),nullif(r.payload->>'phone',''),nullif(r.payload->>'email',''),nullif(r.payload->>'status','')) subtitle,
    case r.kind when 'asset' then 'נכס נדל״ן' when 'investor' then 'רוכש / משקיע נדל״ן' when 'report' then 'דוח נכס'
      when 'evidence' then 'מקור / בדיקה' when 'task' then 'משימה' when 'scenario' then 'תרחיש מימון' else 'רשומת נדל״ן' end badge,
    null::text extra_badge,false is_archived,'real-estate.html?record='||r.id::text href,
    case when upper(r.reference_code)=upper(r.q) then 110
      when public.crm_search_norm(r.title)=r.qn then 80
      when public.crm_search_q_match(public.crm_search_norm(r.title),r.toks,r.phr) then 60 else 30 end rank,
    r.updated_at,'BSD נדל״ן · '||case r.kind when 'asset' then 'כרטיס נכס' when 'investor' then 'כרטיס רוכש / משקיע' when 'report' then 'דוח נכס' when 'evidence' then 'מקורות ובקרה' else 'רשומה מקורית' end location,
    '[]'::jsonb linked,false fuzzy,'בפרטי הנדל״ן'::text matched_in,null::jsonb presence,'estate'::text division
  from estate_rows r
  where public.crm_search_q_match(r.hay,r.toks,r.phr)
    or (length(public.crm_search_digits(r.q))>=5 and r.q ~ '^[0-9\s+().‐‑–-]+$'
      and public.crm_search_digits(r.payload->>'phone') like '%'||public.crm_search_digits(r.q)||'%')
)
select z.* from (select * from crm_details union all select * from estate) z
order by z.fuzzy asc,z.rank desc,z.updated_at desc nulls last,z.kind,z.id
limit (select lim from params)
$$;
revoke all on function public.bsd_unified_search(text,integer) from public,anon;
grant execute on function public.bsd_unified_search(text,integer) to authenticated,service_role;
