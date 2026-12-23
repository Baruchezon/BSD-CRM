-- OAuth grants are sealed by the worker before persistence. No client access.
create table public.estate_drive_link (
 singleton boolean primary key default true check(singleton),
 sealed text not null check(length(sealed) between 40 and 8192),
 renewed_at timestamptz not null default now()
);
alter table public.estate_drive_link enable row level security;
revoke all on public.estate_drive_link from public,anon,authenticated;
grant select,insert,update on public.estate_drive_link to service_role;
notify pgrst, 'reload schema';