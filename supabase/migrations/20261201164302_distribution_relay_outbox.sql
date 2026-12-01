-- 01.12.2026 (ברוך): every distribution tick/save, from the «הפצה» screen or the business card,
-- already lands in business_distribution_notify_log through the DB triggers. No edge function
-- delivers it (distribution-channel-notify is not deployed, no secret), so Eldad relays the rows
-- to Adam (Facebook/Instagram), Roman (website) and Yossi (everything) and marks them relayed.
-- Alerts apply only from setup onward: rows that existed before this migration are closed
-- as «not relayed». Nothing is sent from the database; no sending flag is touched.
begin;

alter table public.business_distribution_notify_log
  add column if not exists relayed_at timestamptz,
  add column if not exists relayed_by text,
  add column if not exists relay_note text;

update public.business_distribution_notify_log
set relayed_at = now(),
    relayed_by = 'setup-2026-12-01',
    relay_note = 'לפני הקמת ההתראות האוטומטיות - לא הועבר (ללא השלמה לאחור)'
where relayed_at is null;

create index if not exists business_distribution_notify_log_unrelayed_idx
  on public.business_distribution_notify_log (created_at)
  where relayed_at is null;

CREATE OR REPLACE FUNCTION public.business_distribution_enqueue_notify(p_channel text, p_event text, p_business_id uuid, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_payload jsonb;
  v_log uuid;
  v_secret text := null;
  v_url text := 'https://zcdlegcvfirwzitfxjcs.supabase.co/functions/v1/distribution-channel-notify';
  v_actor text := nullif(btrim(coalesce(p_actor, '')), '');
  v_name text;
begin
  if current_setting('bsd.skip_distribution_notify', true) = 'on' then
    return;
  end if;

  -- 01.12.2026: readable actor name for the relay (uuid -> staff name, empty -> signed-in staff member)
  begin
    if v_actor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select nullif(btrim(p.full_name), '') into v_name from public.profiles p where p.id = v_actor::uuid;
      v_actor := coalesce(v_name, v_actor);
    end if;
    if v_actor is null and auth.uid() is not null then
      select nullif(btrim(p.full_name), '') into v_actor from public.profiles p where p.id = auth.uid();
    end if;
  exception when others then
    null;
  end;

  select jsonb_build_object(
    'event', p_event,
    'channel', p_channel,
    'business_number', b.business_number,
    'anonymous_title', coalesce(
      nullif(btrim(coalesce(b.anonymous_name, '')), ''),
      nullif(btrim(coalesce(b.anon_display_name, '')), ''),
      nullif(btrim(coalesce(b.category, '')), ''),
      'הזדמנות עסקית'
    ),
    'category', b.category,
    'region', b.region,
    'changed_at', to_char(now() at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'changed_by', coalesce(v_actor, nullif(current_setting('bsd.distribution_actor', true), ''), current_user),
    'drive_folder_url', b.media_drive_folder_url
  )
  into v_payload
  from public.businesses b
  where b.id = p_business_id;

  insert into public.business_distribution_notify_log (channel, event, business_id, payload)
  values (p_channel, p_event, p_business_id, coalesce(v_payload, '{}'::jsonb))
  returning id into v_log;

  v_payload := v_payload || jsonb_build_object('log_id', v_log);

  begin
    if to_regnamespace('net') is not null and to_regclass('vault.decrypted_secrets') is not null then
      select decrypted_secret into v_secret
      from vault.decrypted_secrets
      where name = 'DISTRIBUTION_NOTIFY_SECRET'
      limit 1;
    end if;
    if to_regnamespace('net') is not null and v_secret is not null then
      perform net.http_post(
        url := v_url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-distribution-secret', v_secret
        ),
        body := v_payload,
        timeout_milliseconds := 5000
      );
    end if;
  exception when others then
    update public.business_distribution_notify_log
    set last_error = sqlerrm, updated_at = now()
    where id = v_log;
  end;
exception when others then
  return;
end;
$function$;

commit;
