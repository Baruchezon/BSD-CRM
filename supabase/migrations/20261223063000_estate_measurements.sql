-- Keep original image coordinates and scale together. Image rows are immutable to the app.
create table public.estate_measurements(
 id uuid primary key default gen_random_uuid(),
 visual_id uuid not null references public.estate_visuals(id),
 label text not null check(length(trim(label)) between 1 and 96),
 mode text not null check(mode in ('length','area')),
 width integer not null check(width between 1 and 65000),
 height integer not null check(height between 1 and 65000),
 calibration jsonb not null check(jsonb_typeof(calibration)='array' and jsonb_array_length(calibration)=2),
 metres numeric not null check (metres between 0.0001 and 1000000),
 points jsonb not null check (jsonb_typeof(points)='array' and
  case when mode='length' then jsonb_array_length(points)=2 else jsonb_array_length(points) between 3 and 256 end),
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid() references public.profiles(id)
);
create index estate_measurements_visual on public.estate_measurements(visual_id,created_at desc);
create function bsd_private.check_drawing_points() returns trigger language plpgsql set search_path='' as $$
declare p jsonb;
begin
 for p in select value from jsonb_array_elements(new.calibration || new.points) loop
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p)<>2
    or jsonb_typeof(p->0)<>'number' or jsonb_typeof(p->1)<>'number'
    or (p->>0)::numeric not between 0 and new.width or (p->>1)::numeric not between 0 and new.height then
    raise exception 'Invalid position on drawing';
  end if;
 end loop;
 if (new.calibration->0)=(new.calibration->1) then raise exception 'Invalid calibration'; end if;
 return new;
end $$;
revoke all on function bsd_private.check_drawing_points() from public,anon,authenticated;
create trigger estate_validate_drawing before insert on public.estate_measurements for each row execute function bsd_private.check_drawing_points();
alter table public.estate_measurements enable row level security;
revoke all on public.estate_measurements from public,anon,authenticated;
grant select,insert(visual_id,label,mode,width,height,calibration,metres,points) on public.estate_measurements to authenticated;
create policy estate_measurement_read on public.estate_measurements for select to authenticated using (
 (select public.estate_access()) in ('admin','edit','read') and exists (select 1 from public.estate_visuals v where v.id=visual_id));
create policy estate_measurement_save on public.estate_measurements for insert to authenticated with check (
 created_by=(select auth.uid()) and (select public.estate_access()) in ('admin','edit')
 and exists(select 1 from public.estate_visuals v where v.id=visual_id and v.category in ('site','floor','section','front','illustration') and v.status not in ('render','photo')));
