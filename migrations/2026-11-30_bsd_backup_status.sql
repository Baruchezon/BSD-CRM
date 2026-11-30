begin;

create table if not exists public.bsd_backup_status (
  id boolean primary key default true check (id),
  latest_backup_at timestamptz,
  latest_check_at timestamptz,
  verified_backup_at timestamptz,
  check_result text check (check_result in ('passed', 'failed')),
  check (
    check_result is distinct from 'passed'
    or (verified_backup_at is not null and latest_check_at is not null
        and verified_backup_at <= latest_check_at)
  )
);

alter table public.bsd_backup_status enable row level security;
revoke all on public.bsd_backup_status from public, anon, authenticated;
grant select on public.bsd_backup_status to authenticated;
grant select, insert, update on public.bsd_backup_status to service_role;
create policy "Staff can read backup status" on public.bsd_backup_status
  for select to authenticated using (public.is_admin_or_manager(auth.uid()));

commit;
