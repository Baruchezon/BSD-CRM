do $test$
declare f public.bsd_buyer_followups%rowtype; x uuid:=gen_random_uuid(); ack uuid:=gen_random_uuid(); pe uuid; p text:=gen_random_uuid()::text;
begin
 select * into strict f from public.bsd_buyer_followups where channel='054' and contact_kind='anonymous' and decision is null limit 1;
 begin
 insert into public.bsd_buyer_followups(id,owner_id,buyer_id,business_ids,channel,body,contact_kind) values(x,f.owner_id,f.buyer_id,f.business_ids,'077','synthetic test','anonymous');
 select event_id into strict pe from bsd_private.buyer_wa_events where source='ai_anon_prepared' and source_id=x;
 if exists(select 1 from public.anon_distributions where id=x) then raise exception 'Premature distribution';end if;
 insert into public.whatsapp_messages(id,event_kind,phone_e164,direction,status,message_type,message_text,provider_message_id,lead_id,sent_by,client_request_id,is_test)
 values(ack,'outbound_attempt','+972500000000','outbound','sent','document','synthetic test',p,f.buyer_id,f.owner_id,x,false);
 update public.whatsapp_messages set status='delivered' where id=ack;
 if (select decision from public.bsd_buyer_followups where id=x) is distinct from 'submitted' then raise exception 'Missing automatic receipt';end if;
 if (select count(*) from bsd_private.buyer_wa_events where source='anon_distributions' and source_id=x)<>1 then raise exception 'Receipt not recorded exactly once';end if;
 if exists(select 1 from public.business_outreach_events where id=pe and visible_to_owner) then raise exception 'Duplicate visible pending event';end if;
 if not exists(select 1 from public.anon_distributions where id=x and delivery_status='sent') then raise exception 'Missing file distribution';end if;
 raise sqlstate 'ZP001';
 exception when sqlstate 'ZP001' then null;end;
 if exists(select 1 from public.bsd_buyer_followups where id=x) then raise exception 'Rollback failed';end if;
end $test$;