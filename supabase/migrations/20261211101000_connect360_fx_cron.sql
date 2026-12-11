-- Connect360 International: Bank of Israel rates twice a day (Israel ~14:23 / ~17:23 in winter)
select cron.schedule('bsd-fx-rates-sync', '23 12,15 * * *',
$$select net.http_post(url:='https://zcdlegcvfirwzitfxjcs.supabase.co/functions/v1/fx-rates-sync', headers:=jsonb_build_object('Content-Type','application/json','x-fx-token',(select token from public.fx_sync_auth where id=true)), body:='{}'::jsonb, timeout_milliseconds:=60000)$$);
