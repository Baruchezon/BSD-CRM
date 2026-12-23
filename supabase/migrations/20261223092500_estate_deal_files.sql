create table public.estate_deal_files (
 asset_id uuid primary key references public.estate_records(id) on delete cascade,
 folder text unique, sections jsonb not null default '{}', inventory jsonb not null default '[]',
 last_scan timestamptz, issue text, attempts int not null default 0, lease uuid, due timestamptz not null default now()
);
create table public.estate_tours(
 visual_id uuid primary key references public.estate_drawing_scales(visual_id) on delete cascade,
 plan jsonb not null check(jsonb_typeof(plan)='object')
);
alter table public.estate_tours enable row level security;
alter table public.estate_deal_files enable row level security;
revoke all on public.estate_deal_files,public.estate_tours from public,anon,authenticated;
grant all on public.estate_deal_files,public.estate_tours to service_role;
grant select(asset_id,folder,sections,inventory,last_scan,issue) on public.estate_deal_files to authenticated;
grant select on public.estate_tours to authenticated;
create policy tour_visible on public.estate_tours for select to authenticated using(
 exists(select 1 from public.estate_drawing_scales s where s.visual_id=estate_tours.visual_id)
);
create policy estate_deal_files_visible on public.estate_deal_files for select to authenticated using(
 (select public.estate_access()) in ('edit','admin') and exists(select 1 from public.estate_records a where a.id=estate_deal_files.asset_id and not a.archived and a.kind='asset')
);
create function bsd_private.new_estate_folder() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.estate_deal_files(asset_id) values (new.id) on conflict(asset_id) do nothing;
 return new;
end $$;
revoke all on function bsd_private.new_estate_folder() from public,anon,authenticated;
create trigger estate_deal_created after insert or update of archived on public.estate_records for each row when(new.kind='asset' and not new.archived) execute function bsd_private.new_estate_folder();
insert into public.estate_deal_files(asset_id) select id from public.estate_records where kind='asset' and not archived;
create function public.claim_estate_deal(scan boolean) returns setof public.estate_deal_files language sql security definer set search_path='' as $$
 update public.estate_deal_files d set lease=gen_random_uuid(),due=now()+interval '10 minutes',attempts=attempts+1
 where d.asset_id=(select f.asset_id from public.estate_deal_files f join public.estate_records a on a.id=f.asset_id
 where not a.archived and a.kind='asset' and (f.folder is not null)=scan and f.due<=now()
 order by f.due limit 1 for update of f skip locked) returning d.*;
$$;
revoke all on function public.claim_estate_deal(boolean) from public,anon,authenticated;
grant execute on function public.claim_estate_deal(boolean) to service_role;
create function public.rescan_estate(deal uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if coalesce(public.estate_access(),'') not in ('admin','edit') then return false; end if;
 update public.estate_deal_files set due=now() where asset_id=deal and lease is null and (last_scan is null or last_scan<now()-interval '30 seconds');
 return found;
end $$;
revoke all on function public.rescan_estate(uuid) from public,anon;
grant execute on function public.rescan_estate(uuid) to authenticated;
notify pgrst, 'reload schema';
