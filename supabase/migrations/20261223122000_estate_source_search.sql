-- Private, replaceable search data. Drive continues to own the originals.
create table public.estate_sources (
 asset_id uuid not null references public.estate_deal_files(asset_id) on delete cascade,
 file_id text not null check(file_id ~ '^[a-zA-Z0-9_-]{10,150}$'),
 modified text not null,
 title text not null,
 parent text,
 active boolean not null default true,
 notes jsonb not null default '[]' check(jsonb_typeof(notes)='array'),
 passages jsonb not null default '[]' check(jsonb_typeof(passages)='array'),
 primary key(asset_id,file_id)
);
alter table public.estate_sources enable row level security;
revoke all on public.estate_sources from public,anon,authenticated;
grant select on public.estate_sources to authenticated;
grant all on public.estate_sources to service_role;
create policy estate_source_read on public.estate_sources for select to authenticated using(
 active and (select public.estate_access()) in ('admin','edit')
 and exists (select 1 from public.estate_deal_files f where f.asset_id=estate_sources.asset_id
 and (estate_sources.parent is not null or f.inventory @> jsonb_build_array(jsonb_build_object('id',estate_sources.file_id,'modified',estate_sources.modified,'searchable',true)))));
create function public.estate_search_pages(deal uuid, words text[])
returns table(file_id text,title text,part text,excerpt text,score integer)
language sql stable security invoker set search_path='' as $$
 with terms as (select distinct lower(w) w from unnest(words[1:12]) w where length(w) between 2 and 50),
 hits as (select s.file_id,s.title, p->>'part' part,p->>'text' excerpt,
 (select count(*)::integer from terms where strpos(lower(p->>'text'),w)>0) score
 from public.estate_sources s cross join lateral jsonb_array_elements(s.passages) p
 where s.asset_id=deal and s.active)
 select * from hits where score>0 order by score desc,file_id,part limit 12
$$;
revoke all on function public.estate_search_pages(uuid,text[]) from public,anon;
grant execute on function public.estate_search_pages(uuid,text[]) to authenticated;
create function public.estate_scan_for_batch() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.estate_deal_files set due=now() where asset_id=new.asset_id and lease is null;
 return new;
end $$;
revoke all on function public.estate_scan_for_batch() from public,anon,authenticated;
create trigger estate_scan_before_reports after insert on public.estate_report_jobs for each row when (new.seq=1) execute function public.estate_scan_for_batch();
