create table public.estate_visuals(
 id uuid primary key default gen_random_uuid(),
 asset_id uuid not null references public.estate_records(id),
 title text not null check(length(trim(title)) between 1 and 180),
 category text not null check(category in ('floor','site','front','section','illustration','render','satellite','photo','other')),
 sheet text not null default '' check(length(sheet)<=180),
 source text not null check(length(trim(source)) between 1 and 450),
 url text check(url is null or (url like 'https://%' and length(url)<2000)),
 issued date,
 status text not null check(status in ('published','proposal','plan','render','photo','other')),
 image text not null check(octet_length(image)<1200000 and image ~ '^data:image/(jpeg|webp|png);base64,[A-Za-z0-9+/]+=*$'),
 seq int not null default 100,
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid() references public.profiles(id),
 unique(asset_id,source,title,sheet)
);
alter table public.estate_visuals enable row level security;
revoke all on public.estate_visuals from public,anon,authenticated;
grant select, insert(asset_id,title,category,sheet,source,url,issued,status,image,seq) on public.estate_visuals to authenticated;
create policy estate_visual_read on public.estate_visuals for select to authenticated using (
 (select public.estate_access()) in ('admin','edit','read') and exists(select 1 from public.estate_records a where a.id=estate_visuals.asset_id and a.kind='asset' and not a.archived));
create policy estate_visual_insert on public.estate_visuals for insert to authenticated with check (
 created_by=(select auth.uid()) and (select public.estate_access()) in ('admin','edit') and exists(select 1 from public.estate_records a where a.id=estate_visuals.asset_id and a.kind='asset' and not a.archived));
