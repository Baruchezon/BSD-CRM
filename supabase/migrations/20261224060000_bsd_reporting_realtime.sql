-- Control-center visibility is a separate per-user preference, never an archive operation.
create table public.bsd_control_visibility (
 owner_id uuid not null references public.profiles(id) on delete cascade,
 record_table text not null check (record_table in ('businesses','leads','brokers')),
 record_id uuid not null,
 hidden boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key (owner_id,record_table,record_id)
);
alter table public.bsd_control_visibility enable row level security;
revoke all on public.bsd_control_visibility from public,anon,authenticated;
grant select,insert,update on public.bsd_control_visibility to authenticated;
grant all on public.bsd_control_visibility to service_role;
create policy control_visibility_own on public.bsd_control_visibility for all to authenticated
 using (owner_id=(select auth.uid()) and (select public.is_active_user()) and (select public.is_manager_or_admin()))
 with check (owner_id=(select auth.uid()) and (select public.is_active_user()) and (select public.is_manager_or_admin()));

-- Only a scope and timestamp are published; never transmit customer records in change events.
create table public.bsd_reporting_signal (
 id uuid primary key default gen_random_uuid(),
 scope text not null,
 created_at timestamptz not null default now()
);
create index bsd_reporting_signal_created_idx on public.bsd_reporting_signal(created_at);
alter table public.bsd_reporting_signal enable row level security;
revoke all on public.bsd_reporting_signal from public,anon,authenticated;
grant select on public.bsd_reporting_signal to authenticated;
grant all on public.bsd_reporting_signal to service_role;
create policy reporting_signal_staff on public.bsd_reporting_signal for select to authenticated
 using ((select public.is_active_user()) and (select public.is_manager_or_admin()));
create function bsd_private.signal_reporting_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.bsd_reporting_signal(scope) values (TG_TABLE_NAME);
 return null;
end;
$$;
revoke all on function bsd_private.signal_reporting_change() from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['businesses','leads','brokers','activity_log','record_notes','phone_calls','tasks','matches','business_distribution_channels','business_access_grants','seller_portal_accounts','marketing_report_runs','bsd_followup_control','bsd_followup_calendar','bsd_followup_calendar_sync','bsd_control_visibility'] loop
  execute format('create trigger bsd_reporting_change after insert or update or delete on public.%I for each statement execute function bsd_private.signal_reporting_change()',t);
 end loop;
end $$;
alter publication supabase_realtime add table public.bsd_reporting_signal;
select cron.schedule('bsd-reporting-signal-retention','17 3 * * *',$$delete from public.bsd_reporting_signal where created_at < now() - interval '7 days'$$);

-- Brokers had no equivalent agreement-status audit trigger; dates are recorded from new changes only.
create trigger trg_brokers_handler_agreement_log after update of agreement_status,handled_by on public.brokers
 for each row execute function public.trg_log_handler_and_agreement_change();

-- Reports use actual sent timestamps when the activity log lacks a date; no inferred history.
create or replace view public.rpt_agreements with (security_invoker=true) as
 WITH ev AS (
         SELECT smart_report_agreement_events.entity,
            smart_report_agreement_events.entity_id,
            smart_report_agreement_events.sent_at,
            smart_report_agreement_events.signed_at
           FROM smart_report_agreement_events() smart_report_agreement_events(entity, entity_id, sent_at, signed_at)
        )
 SELECT b.id,
    b.entity,
    b.kind,
    b.name,
    b.number,
    b.contact,
    b.phone,
    b.email,
    b.city,
    b.agreement_status,
    b.agreement_status = 'יש הסכם חתום'::text AS signed,
    greatest(ev.sent_at, bs.agreement_email_sent_at) AS sent_at,
    ev.signed_at,
    b.handler,
    b.handler_id,
    b.created_at,
    b.archived
   FROM public.rpt_businesses b
     JOIN public.businesses bs ON bs.id = b.id
     LEFT JOIN ev ON ev.entity = 'businesses'::text AND ev.entity_id = b.id
UNION ALL
 SELECT l.id,
    l.entity,
    l.kind,
    COALESCE(l.business_name, l.name) AS name,
    l.number,
    l.contact,
    l.phone,
    l.email,
    l.city,
    l.agreement_status,
    l.agreement_status = 'יש הסכם חתום'::text AS signed,
    greatest(ev.sent_at, ls.agreement_email_sent_at) AS sent_at,
    coalesce(ev.signed_at, ls.agreement_signed_date::timestamp AT TIME ZONE 'Asia/Jerusalem') AS signed_at,
    l.handler,
    l.handler_id,
    l.created_at,
    l.archived
   FROM public.rpt_leads l
     JOIN public.leads ls ON ls.id = l.id
     LEFT JOIN ev ON ev.entity = 'leads'::text AND ev.entity_id = l.id
UNION ALL
 SELECT r.id,
    r.entity,
    r.kind,
    r.name,
    r.number,
    r.contact,
    r.phone,
    r.email,
    r.city,
    r.agreement_status,
    r.agreement_status = 'יש הסכם חתום'::text AS signed,
    greatest(ev.sent_at, br.agreement_email_sent_at) AS sent_at,
    ev.signed_at,
    r.handler,
    r.handler_id,
    r.created_at,
    r.archived
   FROM public.rpt_brokers r
     JOIN public.brokers br ON br.id = r.id
     LEFT JOIN ev ON ev.entity = 'brokers'::text AND ev.entity_id = r.id;

