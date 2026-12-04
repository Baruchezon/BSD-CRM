alter table public.brokers add column if not exists cooperation_completed_token uuid;

update public.brokers
set cooperation_completed_token = cooperation_token
where agreement_status = 'יש הסכם חתום' and agreement_pdf_path is not null
  and cooperation_token is not null and cooperation_completed_token is null;

alter table public.signed_agreements drop constraint signed_agreements_table_name_check;
alter table public.signed_agreements add constraint signed_agreements_table_name_check
  check (table_name in ('businesses', 'leads', 'brokers'));

create policy signed_agreements_broker_select on public.signed_agreements
for select to authenticated using (
  table_name = 'brokers' and public.has_agreement_record_access('brokers', record_id, auth.uid())
);

create or replace function public.prepare_broker_cooperation(p_broker_id uuid, p_pct numeric)
returns text language plpgsql security definer
set search_path = pg_catalog, public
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
  if broker.is_archived or broker.status <> 'פעיל' then
    raise exception 'לא ניתן להפיק קישור חדש לכרטיס זה';
  end if;
  offer_token := gen_random_uuid();
  short_code := public.wa_create_agreement_short_link(
    'https://baruchezon.github.io/bsd-contracts/bsd-contract-signing-broker.html?offer=' || offer_token,
    'brokers', p_broker_id
  );
  update public.brokers
  set cooperation_pct = p_pct, cooperation_token = offer_token, cooperation_prepared_at = now(),
      agreement_status = case when broker.agreement_status = 'יש הסכם חתום' then broker.agreement_status
                              else 'נשלח הסכם לחתימה' end,
      updated_at = now()
  where id = p_broker_id;
  return short_code;
end;
$$;

create or replace function public.record_broker_signed_offer(
  p_broker_id uuid, p_token uuid, p_number text, p_path text, p_size bigint,
  p_first text, p_last text, p_email text, p_office text, p_city text, p_address text
)
returns boolean language plpgsql security invoker
set search_path = pg_catalog, public
as $$
declare broker public.brokers%rowtype;
begin
  select * into broker from public.brokers where id = p_broker_id for update;
  if not found or broker.cooperation_token is distinct from p_token
    or broker.is_archived or broker.status <> 'פעיל'
    or broker.cooperation_prepared_at is null or broker.cooperation_prepared_at <= now() - interval '60 days'
    or broker.agreement_status not in ('נשלח הסכם לחתימה','יש הסכם חתום') then
    return false;
  end if;
  if broker.cooperation_completed_token = p_token then
    return broker.agreement_number = p_number and broker.agreement_pdf_path = p_path;
  end if;
  if p_path <> 'agreements/brokers/' || p_token || '/' || p_broker_id || '.pdf'
    or nullif(btrim(p_first), '') is null or nullif(btrim(p_last), '') is null
    or nullif(btrim(p_email), '') is null or nullif(btrim(p_office), '') is null
    or nullif(btrim(p_city), '') is null then
    return false;
  end if;

  if broker.agreement_status = 'יש הסכם חתום' and broker.agreement_pdf_path is not null then
    insert into public.signed_agreements (table_name, record_id, agreement_number, storage_path, signer_name, phone_at_signing, signed_at)
    values ('brokers', broker.id, coalesce(broker.agreement_number, 'manual-' || broker.id),
      broker.agreement_pdf_path, broker.full_name, broker.phone, coalesce(broker.agreement_pdf_uploaded_at, now()))
    on conflict do nothing;
  end if;
  insert into public.signed_agreements (table_name, record_id, agreement_number, storage_path, file_size, signer_name, phone_at_signing)
  values ('brokers', broker.id, p_number, p_path, p_size, btrim(p_first) || ' ' || btrim(p_last), broker.phone)
  on conflict do nothing;

  update public.brokers
  set first_name = btrim(p_first), last_name = btrim(p_last), full_name = btrim(p_first) || ' ' || btrim(p_last),
    email = btrim(p_email), office_name = btrim(p_office), city = btrim(p_city),
    address = coalesce(nullif(btrim(p_address), ''), broker.address),
    agreement_status = 'יש הסכם חתום', agreement_number = p_number, agreement_pdf_path = p_path,
    agreement_pdf_uploaded_at = now(), agreement_pdf_uploaded_by = null,
    agreement_email_sent_at = null, agreement_email_last_error = null,
    cooperation_completed_token = p_token, updated_at = now()
  where id = p_broker_id;
  return true;
end;
$$;

revoke all on function public.record_broker_signed_offer(uuid,uuid,text,text,bigint,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_broker_signed_offer(uuid,uuid,text,text,bigint,text,text,text,text,text,text) to service_role;
