-- Broker history shares the notes source used by agreement preparation.
alter table public.record_notes
  add column broker_call_at timestamptz,
  drop constraint record_notes_table_name_check,
  add constraint record_notes_table_name_check check (table_name in ('leads','businesses','matches','brokers')),
  add constraint broker_call_note_kind check (broker_call_at is null or table_name='brokers');
create index record_notes_broker_calls on public.record_notes(record_id,broker_call_at desc,created_at desc)
  where table_name='brokers' and broker_call_at is not null;

create policy broker_notes_read on public.record_notes as restrictive for select
  using (table_name <> 'brokers' or (public.is_active_user() and public.is_broker_viewer()
    and exists (select 1 from public.brokers b where b.id=record_notes.record_id and
      (public.is_manager_or_admin() or auth.uid() in (b.created_by,b.handled_by)))));
create policy broker_notes_write on public.record_notes as restrictive for insert
  with check (table_name <> 'brokers' or (public.is_active_user() and public.is_broker_viewer()
    and author_id=auth.uid() and length(trim(note_text))>0
    and exists (select 1 from public.brokers b where b.id=record_notes.record_id and not b.is_archived and
      (public.is_manager_or_admin() or auth.uid() in (b.created_by,b.handled_by)))));
alter policy agent_notes_scope on public.record_notes
  with check ((not bsd_private.agent_role()) or (bsd_private.active_agent() and author_id=auth.uid() and
    case table_name
      when 'matches' then bsd_private.owns_match(record_id)
      when 'leads' then bsd_private.owns_lead(record_id)
      when 'businesses' then public.has_full_business_access(record_id,auth.uid())
      when 'brokers' then exists(select 1 from public.brokers b where b.id=record_notes.record_id and auth.uid() in (b.created_by,b.handled_by))
      else false end));

create function public.save_broker_call(p_broker_id uuid,p_note_id uuid,p_text text,p_local_time timestamp without time zone default null)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  call_time timestamptz:=coalesce(p_local_time at time zone 'Asia/Jerusalem',now());
  saved uuid;
begin
  if auth.uid() is null or p_note_id is null or nullif(trim(p_text),'') is null or length(p_text)>12000 then
    raise exception 'invalid_broker_call';
  end if;
  if not isfinite(call_time) or call_time>now() or (p_local_time is not null and (call_time at time zone 'Asia/Jerusalem')<>p_local_time) then
    raise exception 'invalid_call_time';
  end if;
  insert into public.record_notes(id,table_name,record_id,author_id,note_text,broker_call_at)
  values(p_note_id,'brokers',p_broker_id,auth.uid(),trim(p_text),call_time)
  on conflict(id) do nothing returning id into saved;
  if saved is null then
    select id into strict saved from public.record_notes where id=p_note_id and table_name='brokers' and record_id=p_broker_id
      and author_id=auth.uid() and note_text=trim(p_text) and broker_call_at is not null
      and (p_local_time is null or broker_call_at=call_time);
  end if;
  return saved;
end;
$$;
revoke all on function public.save_broker_call(uuid,uuid,text,timestamp) from public,anon;
grant execute on function public.save_broker_call(uuid,uuid,text,timestamp) to authenticated;
notify pgrst, 'reload schema';
