-- Persist every distribution change through the same database outbox, regardless
-- of whether it originated in the business card or the distribution center.
-- Missing delivery credentials remain visible; this migration sends no old events.
begin;

create or replace function public.business_distribution_notify_additional_channels()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_table_name = 'business_distribution_channels' then
    if tg_op = 'UPDATE' and new.enabled is not distinct from old.enabled then return new; end if;
    perform public.business_distribution_enqueue_notify(new.channel,
      case when new.enabled then 'checked' else 'unchecked' end, new.business_id, new.enabled_by);
  elsif tg_table_name = 'businesses' then
    if new.distribution_status is not distinct from old.distribution_status
      and new.anon_card_active is not distinct from old.anon_card_active then return new; end if;
    perform public.business_distribution_enqueue_notify('agents',
      case when new.anon_card_active or new.distribution_status <> 'not_distributed' then 'checked' else 'unchecked' end,
      new.id, auth.uid()::text);
  else
    if tg_op = 'UPDATE' and new.access_level is not distinct from old.access_level
      and new.active is not distinct from old.active then return new; end if;
    perform public.business_distribution_enqueue_notify('agents',
      case when new.active and new.access_level <> 'none' then 'checked' else 'unchecked' end,
      new.business_id, auth.uid()::text);
  end if;
  return new;
end;
$$;
revoke all on function public.business_distribution_notify_additional_channels() from public, anon, authenticated;

drop trigger if exists trg_business_distribution_other_channels_notify on public.business_distribution_channels;
create trigger trg_business_distribution_other_channels_notify
after insert or update of enabled on public.business_distribution_channels
for each row when (new.channel <> 'facebook')
execute function public.business_distribution_notify_additional_channels();

drop trigger if exists trg_business_distribution_agents_notify on public.businesses;
create trigger trg_business_distribution_agents_notify
after update of distribution_status, anon_card_active on public.businesses
for each row execute function public.business_distribution_notify_additional_channels();

drop trigger if exists trg_business_distribution_grants_notify on public.business_access_grants;
create trigger trg_business_distribution_grants_notify
after insert or update of access_level, revoked_at on public.business_access_grants
for each row execute function public.business_distribution_notify_additional_channels();

-- A bounded, staff-only status API; no webhook URL, token or payload is exposed.
create or replace function public.business_distribution_delivery_health(p_business_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  configured boolean;
  latest_status text;
begin
  perform public.business_distribution_require_staff();
  select exists(select 1 from vault.secrets where name = 'DISTRIBUTION_NOTIFY_SECRET') into configured;
  select status into latest_status from public.business_distribution_notify_log
    where p_business_id is null or business_id = p_business_id
    order by created_at desc, id desc limit 1;
  return jsonb_build_object('configured', configured, 'latest_status', latest_status);
end;
$$;
revoke all on function public.business_distribution_delivery_health(uuid) from public, anon;
grant execute on function public.business_distribution_delivery_health(uuid) to authenticated, service_role;
commit;
