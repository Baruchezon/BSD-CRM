-- One internal BSD real estate team. No inherited access from business-side agents.
create table public.estate_team(
  member uuid primary key references public.profiles(id) on delete cascade,
  level text not null check (level in ('read','edit'))
);
alter table public.estate_team enable row level security;
revoke all on public.estate_team from public,anon,authenticated;
grant select,insert,update(level),delete on public.estate_team to authenticated;
create policy estate_self on public.estate_team for select to authenticated
using(member=(select auth.uid()));
create policy estate_admin on public.estate_team for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role='admin' and not coalesce(p.must_change_password,false)))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role='admin' and not coalesce(p.must_change_password,false)));
create function public.estate_access() returns text language sql stable security invoker set search_path='' as $$
 select case when p.role='admin' then 'admin' else t.level end
 from public.profiles p left join public.estate_team t on t.member=p.id
 where p.id=(select auth.uid()) and p.status='active' and not coalesce(p.must_change_password,false)
$$;
revoke all on function public.estate_access() from public,anon;
grant execute on function public.estate_access() to authenticated;
create table public.estate_records(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('asset','investor','agent','task','evidence','report','scenario')),
 asset_id uuid references public.estate_records(id),
 title text not null check(length(trim(title)) between 1 and 200),
 payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object' and octet_length(payload::text)<500000),
 archived boolean not null default false,
 created_by uuid not null default auth.uid() references public.profiles(id),
 updated_by uuid not null default auth.uid() references public.profiles(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 rev integer not null default 1,
 check(kind not in ('report','evidence') or asset_id is not null)
);
create index estate_asset_idx on public.estate_records(asset_id);
create index estate_recent_idx on public.estate_records(updated_at desc);
alter table public.estate_records enable row level security;
revoke all on public.estate_records from public,anon,authenticated;
grant select,insert(kind,title,asset_id,payload),update(title,payload,archived) on public.estate_records to authenticated;
create policy estate_read on public.estate_records for select to authenticated using ((select public.estate_access()) in ('admin','edit','read'));
create policy estate_insert on public.estate_records for insert to authenticated with check (
 created_by=(select auth.uid()) and (select public.estate_access()) in ('admin','edit') and
 (kind <> 'report' or (select public.estate_access())='admin') and
 (kind <> 'evidence' or payload->>'grade' in ('estimate','pending','missing') or (select public.estate_access())='admin'));
create policy estate_update on public.estate_records for update to authenticated using (
 kind <> 'report' and (select public.estate_access()) in ('admin','edit') and
 (kind <> 'evidence' or payload->>'grade' is distinct from 'verified' or (select public.estate_access())='admin'))
with check ((select public.estate_access()) in ('admin','edit') and
 (kind <> 'evidence' or payload->>'grade' in ('estimate','pending','missing') or (select public.estate_access())='admin'));
create function public.estate_stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.asset_id is not null and not exists(select 1 from public.estate_records where id=new.asset_id and kind='asset') then
  raise exception 'Invalid asset reference';
 end if;
 if new.kind='evidence' then
  if coalesce(new.payload->>'grade','') not in ('verified','pending','estimate','missing') then raise exception 'Unknown source grade';end if;
  if new.payload->>'grade'='verified' and (
    nullif(trim(new.payload->>'source'),'') is null or nullif(trim(new.payload->>'value'),'') is null
    or nullif(new.payload->>'asof','') is null or (new.payload->>'asof')::date > (now() at time zone 'Asia/Jerusalem')::date
    or new.payload->>'checked' is distinct from 'true') then raise exception 'Missing verification details';end if;
 end if;
 if tg_op='UPDATE' then new.updated_by:=auth.uid();new.updated_at:=now();new.rev:=old.rev+1;end if;
 return new;
end $$;
revoke all on function public.estate_stamp() from public,anon,authenticated;
create trigger estate_guard before insert or update on public.estate_records for each row execute function public.estate_stamp();
