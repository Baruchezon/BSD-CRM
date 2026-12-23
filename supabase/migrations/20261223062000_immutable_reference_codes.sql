-- Separate human-readable IDs, independent of the private record UUID and classification.
alter table public.estate_records add column reference_code text;
alter table public.brokers add column reference_code text;
create sequence bsd_private.estate_ref_seq start with 1001;
create sequence bsd_private.broker_ref_seq start with 1001;
revoke all on sequence bsd_private.estate_ref_seq,bsd_private.broker_ref_seq from public,anon,authenticated;
-- Fill oldest first, including archived entries. Only populate the code, leave revisions and source dates untouched.
alter table public.estate_records disable trigger estate_guard;
do $$
declare entry record;
begin
 for entry in select id from public.estate_records where kind='asset' order by created_at,id loop
 update public.estate_records set reference_code='RE'||nextval('bsd_private.estate_ref_seq')::text where id=entry.id;
 end loop;
 for entry in select id from public.brokers order by created_at,id loop
 update public.brokers set reference_code='BR'||nextval('bsd_private.broker_ref_seq')::text where id=entry.id;
 end loop;
end $$;
alter table public.estate_records enable trigger estate_guard;
alter table public.estate_records add constraint estate_ref_kind check ((kind='asset')=(reference_code is not null)),add unique(reference_code);
alter table public.brokers alter column reference_code set not null,add unique(reference_code);
create function bsd_private.stamp_reference_code() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.reference_code is distinct from old.reference_code then raise exception 'Immutable reference';end if;
   return new;
 end if;
 if tg_table_schema<>'public' then raise exception 'Unsupported table'; end if;
 if tg_table_name='brokers' then
   new.reference_code:='BR'||nextval('bsd_private.broker_ref_seq')::text;
 elsif tg_table_name='estate_records' then
   new.reference_code:=case when new.kind='asset' then 'RE'||nextval('bsd_private.estate_ref_seq')::text else null end;
 else raise exception 'Unsupported table';end if;
 return new;
end $$;
revoke all on function bsd_private.stamp_reference_code() from public,anon,authenticated;
create trigger broker_reference before insert or update of reference_code on public.brokers for each row execute function bsd_private.stamp_reference_code();
create trigger asset_reference before insert or update of reference_code on public.estate_records for each row execute function bsd_private.stamp_reference_code();
