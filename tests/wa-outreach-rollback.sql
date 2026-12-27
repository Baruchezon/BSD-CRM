-- Exercise production trigger paths only inside a rollback-only subtransaction.
do $test$
declare b uuid; l uuid; a uuid; m uuid; f uuid:=gen_random_uuid(); dist uuid:=gen_random_uuid(); old_count int; old_status text;
begin
 begin
 select x.business_id,x.buyer_id,x.id,x.status into strict b,l,m,old_status from public.matches x
 join public.leads y on x.buyer_id=y.id join public.businesses z on x.business_id=z.id
 where not y.is_test and not z.is_test and y.type='buyer' and y.lead_side is distinct from 'seller' and not exists(select 1 from public.business_outreach o where o.converted_match_id=x.id) limit 1;
 select id into strict a from public.profiles where role='admin' and status='active' limit 1;
 select count(*) into old_count from public.record_notes where record_id in(l,m);
 insert into public.bsd_buyer_followups(id,owner_id,buyer_id,business_ids,channel,body) values(f,a,l,array[b,b],'054','synthetic private text');
 if exists(select from bsd_private.buyer_wa_events where source_id=f) then raise exception 'premature tracking'; end if;
 update public.bsd_buyer_followups set decision='confirmed' where id=f;
 if (select count(*) from bsd_private.buyer_wa_events where source_id=f)<>1 then raise exception 'dedup failure';end if;
 if (select count(*) from public.record_notes where record_id in(l,m))<>old_count+2 then raise exception 'notes missing';end if;
 insert into public.anon_distributions(id,buyer_id,business_id,match_id,sender_user_id,channel,delivery_status,message) values(dist,l,b,m,a,'whatsapp','sent','private · 054 · test');
 update public.anon_distributions set delivery_status='sent' where id=dist;
 if (select count(*) from bsd_private.buyer_wa_events where source_id=dist)<>1 then raise exception 'duplicate distribution'; end if;
 if (select count(*) from public.business_outreach where converted_match_id=m)<>1 then raise exception 'duplicate business'; end if;
 if exists(select from public.seller_portal_outreach_events where note like '%private%' and outreach_id in(select outreach_id from bsd_private.buyer_wa_events where source_id=f)) then raise exception 'private material in report';end if;
 update public.matches set buyer_response='synthetic private reply' where id=m;
 if not exists(select from public.business_outreach where converted_match_id=m and next_step like 'התקבלה תגובה%') then raise exception 'reply missing';end if;
 if (select status from public.matches where id=m)<>old_status then raise exception 'status changed';end if;
 raise exception using errcode='ZB001',message='rollback test rows';
 exception when sqlstate 'ZB001' then null;
 end;
 if exists(select from bsd_private.buyer_wa_events where source_id in(f,dist)) then raise exception 'rollback failed';end if;
end $test$;
do $test$
declare m uuid; b uuid; l uuid; a uuid; f uuid:=gen_random_uuid(); ack uuid:=gen_random_uuid(); p text:=gen_random_uuid()::text;
begin
 begin
 select x.business_id,x.buyer_id,x.id into strict b,l,m from public.matches x
 join public.leads y on x.buyer_id=y.id join public.businesses z on x.business_id=z.id
 where not y.is_test and not z.is_test and y.type='buyer' and y.lead_side is distinct from 'seller' and not exists(select 1 from public.business_outreach o where o.converted_match_id=x.id) limit 1;
 select id into strict a from public.profiles where role='admin' and status='active' limit 1;
 insert into public.bsd_buyer_followups(id,owner_id,buyer_id,business_ids,channel,body) values(f,a,l,array[b],'077','synthetic test');
 insert into public.whatsapp_messages(id,event_kind,phone_e164,direction,status,message_type,message_text,provider_message_id,lead_id,sent_by,client_request_id,is_test)
 values(ack,'outbound_attempt','+972500000000','outbound','sent','text','synthetic test',p,l,a,f,false);
 update public.whatsapp_messages set status='delivered' where id=ack;
 if (select count(*) from bsd_private.buyer_wa_events where source_id=f)<>1 then raise exception 'receipt not linked exactly once';end if;
 insert into public.whatsapp_messages(event_kind,phone_e164,direction,status,message_type,message_text,context_message_id,lead_id,is_test)
 values('inbound_message','+972500000000','inbound','received','text','synthetic response',p,l,false);
 if not exists(select from public.business_outreach where converted_match_id=m and next_step like 'התקבלה תגובה%') then raise exception 'reply missing';end if;
 update public.whatsapp_messages set status='failed' where id=ack;
 if exists(select from public.business_outreach where converted_match_id=m and hidden_from_owner=false and not exists(select 1 from public.business_outreach_events e where e.outreach_id=business_outreach.id and visible_to_owner)) then raise exception 'unexpected visibility';end if;
 raise exception using errcode='ZB001',message='rollback 077 test';
 exception when sqlstate 'ZB001' then null;
 end;
 if exists(select from bsd_private.buyer_wa_events where source_id=f) then raise exception 'rollback failed';end if;
end $test$;
