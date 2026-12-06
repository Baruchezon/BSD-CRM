-- Applied live 06.12.2026: grant update on business_alert_sends to service_role (bsd-alert-auto marks rows sent/failed),
-- and marked the 7 rows of the 06.12 07:17 UTC run as sent (emails went out; Resend ids were not recorded).
grant update on public.business_alert_sends to service_role;
