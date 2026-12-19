-- One transfer per broker and business. Files are independent delivery events.
-- recorded_at is a registration timestamp, never evidence of a send time.
create table public.broker_deal_transfers (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id),
  business_id uuid not null references public.businesses(id) on delete cascade,
  match_id uuid not null unique default gen_random_uuid()
    references public.matches(id) on delete cascade deferrable initially deferred,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  origin text not null default 'confirmed' check (origin in ('confirmed','history','match','document')),
  unique (broker_id,business_id)
);
create index broker_deal_transfers_business on public.broker_deal_transfers(business_id);
create index broker_deal_transfers_actor on public.broker_deal_transfers(recorded_by);
alter table public.broker_deal_transfers enable row level security;
revoke all on public.broker_deal_transfers from public, anon, authenticated;
grant select,insert on public.broker_deal_transfers to authenticated,service_role;
create policy broker_transfers_read on public.broker_deal_transfers for select to authenticated
using (public.is_broker_viewer());
create policy broker_transfers_add on public.broker_deal_transfers for insert to authenticated
with check (public.is_active_user() and public.is_broker_viewer() and not public.is_viewer_only()
  and recorded_by = auth.uid() and (
    (origin in ('match','document') and pg_trigger_depth() > 0) or
    (origin = 'confirmed' and public.is_manager_or_admin()
      and exists (select 1 from public.brokers b where b.id=broker_deal_transfers.broker_id and b.status='פעיל' and not b.is_archived))
  ));

-- All existing match creation paths, including the WhatsApp RPC and email.
-- Use the pending match ID. A failed insert rolls back both writes.
create function bsd_private.register_broker_transfer_first() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.broker_deal_transfers t where t.broker_id=new.broker_id and t.business_id=new.business_id) then
    return new;
  end if;
  insert into public.broker_deal_transfers(broker_id,business_id,match_id,recorded_by,origin)
    values (new.broker_id,new.business_id,new.id,coalesce(auth.uid(),new.created_by),'match')
    on conflict (broker_id,business_id) do nothing;
  return new;
end;
$$;
revoke all on function bsd_private.register_broker_transfer_first() from public,anon,authenticated;
create trigger broker_transfer_first before insert on public.matches
  for each row when (new.broker_id is not null and new.counterparty_type='broker')
  execute function bsd_private.register_broker_transfer_first();

-- Direct transfer entries generate a match; rows written by the match trigger
-- already have a pending match, so they never call back into this trigger.
create function bsd_private.match_broker_transfer() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.matches(id,broker_id,business_id,counterparty_type,created_by,match_source,last_action,last_action_at)
    values (new.match_id,new.broker_id,new.business_id,'broker',new.recorded_by,
      'העברת עסקה למתווך','נרשמה העברת עסקה למתווך',now());
  return new;
end;
$$;
revoke all on function bsd_private.match_broker_transfer() from public,anon,authenticated;
create trigger broker_transfer_match after insert on public.broker_deal_transfers
  for each row when (new.origin in ('confirmed','document'))
  execute function bsd_private.match_broker_transfer();

-- A standalone business document also records a transfer and receives its
-- canonical match ID. No changes to unrelated broker paperwork.
create function bsd_private.link_broker_document() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare linked_id uuid;
begin
  select t.match_id into linked_id from public.broker_deal_transfers t
    where t.broker_id=new.broker_id and t.business_id=new.business_id;
  if linked_id is null then
    insert into public.broker_deal_transfers(broker_id,business_id,origin,recorded_by)
      values(new.broker_id,new.business_id,'document',coalesce(auth.uid(),new.sent_by))
      on conflict (broker_id,business_id) do nothing;
    select t.match_id into strict linked_id from public.broker_deal_transfers t
      where t.broker_id=new.broker_id and t.business_id=new.business_id;
  end if;
  if new.match_id is not null and new.match_id <> linked_id then
    raise exception 'Broker document does not belong to this match';
  end if;
  new.match_id := linked_id;
  return new;
end;
$$;
revoke all on function bsd_private.link_broker_document() from public,anon,authenticated;
create trigger broker_document_transfer before insert on public.broker_document_log
  for each row when (new.business_id is not null)
  execute function bsd_private.link_broker_document();

insert into public.broker_deal_transfers(broker_id,business_id,match_id,recorded_at,recorded_by,origin)
  select broker_id,business_id,id,created_at,created_by,'history'
  from public.matches where counterparty_type='broker' and broker_id is not null
  on conflict (broker_id,business_id) do nothing;
notify pgrst, 'reload schema';
