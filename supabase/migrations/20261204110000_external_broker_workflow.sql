alter table public.brokers
  add column if not exists office_name text,
  add column if not exists commission_terms text,
  add column if not exists cooperation_pct numeric check (cooperation_pct between 0 and 100),
  add column if not exists cooperation_token uuid,
  add column if not exists cooperation_prepared_at timestamptz;

create unique index if not exists matches_broker_business_unique
  on public.matches (broker_id, business_id) where broker_id is not null;

create or replace function public.prepare_broker_cooperation(p_broker_id uuid, p_pct numeric)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  broker public.brokers%rowtype;
  offer_token uuid;
  short_code text;
begin
  if auth.uid() is null or not public.is_active_user() or public.is_viewer_only() then
    raise exception 'אין הרשאה לשלוח הסכמים';
  end if;
  if p_pct is null or p_pct < 0 or p_pct > 100 or p_pct <> round(p_pct, 2) then
    raise exception 'יש להזין אחוז תקין בין 0 ל־100';
  end if;
  select * into broker from public.brokers where id = p_broker_id for update;
  if not found or not (public.is_admin_or_manager(auth.uid())
      or (public.is_broker_viewer() and (auth.uid() = broker.created_by or auth.uid() = broker.handled_by) is true)) then
    raise exception 'אין הרשאה לכרטיס המתווך';
  end if;
  if broker.is_archived or broker.status <> 'פעיל' or broker.agreement_status = 'יש הסכם חתום' then
    raise exception 'לא ניתן להפיק קישור חדש לכרטיס זה';
  end if;
  offer_token := gen_random_uuid();
  short_code := public.wa_create_agreement_short_link(
    'https://baruchezon.github.io/bsd-contracts/bsd-contract-signing-broker.html?offer=' || offer_token,
    'brokers', p_broker_id
  );
  update public.brokers set cooperation_pct = p_pct, cooperation_token = offer_token,
    cooperation_prepared_at = now(), agreement_status = 'נשלח הסכם לחתימה', updated_at = now()
    where id = p_broker_id;
  return short_code;
end;
$$;

revoke all on function public.prepare_broker_cooperation(uuid,numeric) from public, anon;
grant execute on function public.prepare_broker_cooperation(uuid,numeric) to authenticated;

create or replace function public.get_broker_cooperation(p_token uuid)
returns table (id uuid, pct numeric)
language sql stable
security definer
set search_path = ''
as $$
  select b.id, b.cooperation_pct
    from public.brokers b
    where b.cooperation_token = p_token
      and b.cooperation_prepared_at > now() - interval '60 days'
      and not b.is_archived and b.status = 'פעיל'
      and b.agreement_status in ('נשלח הסכם לחתימה', 'יש הסכם חתום')
  limit 1
$$;

revoke all on function public.get_broker_cooperation(uuid) from public;
grant execute on function public.get_broker_cooperation(uuid) to anon, authenticated, service_role;

create or replace function public.record_broker_anonymous_delivery(
  p_broker_id uuid, p_business_id uuid, p_filename text, p_file_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  match_id uuid;
  sent_at timestamptz := now();
  action_text text := 'נשלח למתווך תקציר אנונימי בוואטסאפ: ' || p_filename;
begin
  if auth.uid() is null or not public.is_active_user() or not public.is_broker_viewer() or public.is_viewer_only() then
    raise exception 'אין הרשאה לתעד שליחה למתווך';
  end if;
  if not exists (select from public.brokers b where b.id = p_broker_id and not b.is_archived and b.status = 'פעיל') then
    raise exception 'המתווך אינו פעיל';
  end if;
  insert into public.matches (business_id, broker_id, counterparty_type, status, match_source, created_by,
    material_type, material_sent_at, last_action, last_action_at)
  values (p_business_id, p_broker_id, 'broker', 'תקציר נשלח', 'שליחת תקציר אנונימי', auth.uid(),
    'תקציר אנונימי', sent_at, action_text, sent_at)
  on conflict (broker_id, business_id) where broker_id is not null do update
    set status = case when matches.status in ('התאמה חדשה', 'ממתין לחתימת סודיות', 'נחתמה סודיות', 'מידע ראשוני נשלח')
      then excluded.status else matches.status end,
    material_type = excluded.material_type, material_sent_at = excluded.material_sent_at,
    last_action = excluded.last_action, last_action_at = excluded.last_action_at
  returning id into match_id;

  insert into public.match_activity_log (match_id, action_type, description, attached_file_id, performed_by)
    values (match_id, 'תקציר אנונימי נשלח', action_text, p_file_id, auth.uid());
  insert into public.broker_document_log (broker_id, business_id, match_id, file_id, file_name, document_type, channel, sent_by)
    values (p_broker_id, p_business_id, match_id, p_file_id, p_filename, 'anonymous_summary', 'whatsapp', auth.uid());
  return match_id;
end;
$$;

revoke all on function public.record_broker_anonymous_delivery(uuid,uuid,text,uuid) from public, anon;
grant execute on function public.record_broker_anonymous_delivery(uuid,uuid,text,uuid) to authenticated;
