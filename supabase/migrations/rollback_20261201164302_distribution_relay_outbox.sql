-- ROLLBACK for migration distribution_relay_outbox (01.12.2026)
begin;
drop index if exists public.business_distribution_notify_log_unrelayed_idx;
alter table public.business_distribution_notify_log
  drop column if exists relay_note,
  drop column if exists relayed_by,
  drop column if exists relayed_at;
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
begin
  if current_setting('bsd.skip_distribution_notify', true) = 'on' then
    return;
  end if;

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
    'changed_by', coalesce(nullif(btrim(coalesce(p_actor, '')), ''), nullif(current_setting('bsd.distribution_actor', true), ''), current_user),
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
