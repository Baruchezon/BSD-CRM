-- Trusted PDF geometry for immutable drawings, never supplied by clients.
create table public.estate_drawing_scales (
 visual_id uuid primary key references public.estate_visuals(id) on delete cascade,
 image_digest text not null check(length(image_digest)=32),
 width integer not null check(width between 1 and 65000),
 height integer not null check(height between 1 and 65000),
 sheet integer not null check(sheet>=1),
 denominator integer not null check(denominator between 1 and 100000),
 ppm double precision not null check(ppm>0 and ppm<1000000),
 dimensions jsonb not null check(jsonb_typeof(dimensions)='array' and jsonb_array_length(dimensions) between 2 and 20000),
 created_at timestamptz not null default now()
);
alter table public.estate_drawing_scales enable row level security;
revoke all on public.estate_drawing_scales from public,anon,authenticated;
grant select(visual_id,width,height,ppm,sheet,denominator,dimensions) on public.estate_drawing_scales to authenticated;
create policy estate_scale_read on public.estate_drawing_scales for select to authenticated using (
 exists(select 1 from public.estate_visuals v where v.id=visual_id and md5(v.image)=image_digest)
);
