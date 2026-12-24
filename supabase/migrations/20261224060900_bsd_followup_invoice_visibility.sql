create table public.bsd_followup_invoice_visibility (
 owner_id uuid not null references public.profiles(id) on delete cascade,
 invoice_id uuid not null,
 hidden boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key(owner_id,invoice_id)
);
alter table public.bsd_followup_invoice_visibility enable row level security;
revoke all on public.bsd_followup_invoice_visibility from public,anon,authenticated;
grant select,insert,update on public.bsd_followup_invoice_visibility to authenticated;
grant all on public.bsd_followup_invoice_visibility to service_role;
create policy followup_invoice_visibility_own on public.bsd_followup_invoice_visibility for all to authenticated
 using (owner_id=(select auth.uid()) and (select public.is_active_user()) and (select public.is_admin()))
 with check (owner_id=(select auth.uid()) and (select public.is_active_user()) and (select public.is_admin()));
create trigger bsd_reporting_change after insert or update or delete on public.bsd_followup_invoice_visibility for each statement execute function bsd_private.signal_reporting_change();
