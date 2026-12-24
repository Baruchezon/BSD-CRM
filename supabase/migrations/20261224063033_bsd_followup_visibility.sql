-- Tracking visibility is isolated from CRM cards and source financial/calendar data.
create table if not exists public.bsd_followup_visibility (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  record_key text not null check (length(record_key) between 3 and 1024 and record_key ~ '^(leads|businesses|brokers|tasks|meetings|invoices):.+$'),
  signature text not null check (length(signature) <= 32768),
  hidden boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (owner_id, record_key)
);
alter table public.bsd_followup_visibility enable row level security;
revoke all on public.bsd_followup_visibility from public, anon, authenticated;
grant select, insert, update on public.bsd_followup_visibility to authenticated;
create policy followup_visibility_own on public.bsd_followup_visibility
  for all to authenticated
  using (owner_id=(select auth.uid()) and (select public.is_active_user()) and (select public.is_admin()))
  with check (owner_id=(select auth.uid()) and (select public.is_active_user()) and (select public.is_admin()));
