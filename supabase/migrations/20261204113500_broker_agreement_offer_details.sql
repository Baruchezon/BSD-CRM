alter table public.brokers
  add column if not exists cooperation_offer_details jsonb;

create or replace function public.prepare_broker_cooperation_offer(
  p_broker_id uuid,
  p_pct numeric,
  p_name text,
  p_phone text,
  p_email text,
  p_office text,
  p_terms text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  broker_id uuid := p_broker_id;
  broker_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  first_name_value text := split_part(broker_name, ' ', 1);
  broker_phone text := btrim(coalesce(p_phone, ''));
  phone_digits text := regexp_replace(broker_phone, '\D', '', 'g');
  broker_email text := nullif(btrim(coalesce(p_email, '')), '');
  broker_office text := nullif(btrim(coalesce(p_office, '')), '');
  terms text := nullif(btrim(coalesce(p_terms, '')), '');
  short_code text;
begin
  if auth.uid() is null or not public.is_active_user() or public.is_viewer_only()
    or not public.is_broker_viewer() then
    raise exception 'אין הרשאה להכין הסכם מתווך';
  end if;
  if phone_digits like '972%' then
    phone_digits := '0' || substr(phone_digits, 4);
  end if;
  if broker_name = '' or char_length(broker_name) > 100 or char_length(broker_phone) > 32
    or broker_phone !~ '^\+?[0-9(). -]+$' or phone_digits !~ '^[0-9]{8,15}$'
    or char_length(broker_email) > 100 or char_length(broker_office) > 100
    or char_length(terms) > 700 or length(terms) - length(replace(terms, chr(10), '')) > 14 then
    raise exception 'יש לבדוק את שם המתווך, הטלפון ואורך התנאים המיוחדים';
  end if;

  if broker_id is null then
    perform pg_advisory_xact_lock(hashtextextended('broker-phone:' || phone_digits, 0));
    if exists (
      select 1 from public.brokers b
      where regexp_replace(regexp_replace(b.phone, '\D', '', 'g'), '^972', '0') = phone_digits
        and not b.is_archived
    ) then
      raise exception 'כבר קיים כרטיס עם מספר הטלפון הזה. יש להפיק את ההסכם מהכרטיס הקיים.';
    end if;

    insert into public.brokers (first_name, last_name, full_name, phone, email, office_name, created_by)
    values (first_name_value, btrim(substr(broker_name, length(first_name_value) + 1)),
      broker_name, broker_phone, broker_email, broker_office, auth.uid())
    returning id into broker_id;
  end if;

  -- The original issuer checks ownership and the agreement sending permission,
  -- locks the card and replaces any earlier offer, all in this transaction.
  short_code := public.prepare_broker_cooperation(broker_id, p_pct);

  update public.brokers b
  set first_name = first_name_value,
      last_name = btrim(substr(broker_name, length(first_name_value) + 1)),
      full_name = broker_name, phone = broker_phone, email = broker_email, office_name = broker_office,
      cooperation_offer_details = jsonb_build_object(
        'token', b.cooperation_token, 'name', broker_name, 'phone', broker_phone,
        'email', broker_email, 'office', broker_office, 'terms', terms
      )
  where b.id = broker_id;
  return short_code;
end;
$$;

revoke all on function public.prepare_broker_cooperation_offer(uuid,numeric,text,text,text,text,text) from public, anon;
grant execute on function public.prepare_broker_cooperation_offer(uuid,numeric,text,text,text,text,text) to authenticated;

create or replace function public.get_broker_cooperation_offer(p_token uuid)
returns table (id uuid, pct numeric, name text, phone text, email text, office text, terms text)
language sql stable
security definer
set search_path = ''
as $$
  select o.id, o.pct, d.offer->>'name', d.offer->>'phone', d.offer->>'email', d.offer->>'office', d.offer->>'terms'
    from public.get_broker_cooperation(p_token) o
    join public.brokers b on b.id = o.id
    cross join lateral (
      select case when b.cooperation_offer_details->>'token' = p_token::text
        then b.cooperation_offer_details end as offer
    ) d
$$;

revoke all on function public.get_broker_cooperation_offer(uuid) from public;
grant execute on function public.get_broker_cooperation_offer(uuid) to anon, authenticated, service_role;
