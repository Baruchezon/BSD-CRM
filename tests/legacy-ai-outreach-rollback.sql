-- Rollback-only tests; the customer's real handoff remains untouched.
do $test$
declare f public.bsd_buyer_followups%rowtype; n uuid:=gen_random_uuid(); plain uuid:=gen_random_uuid(); mid uuid; old_count int;
begin
 select f0.* into strict f from public.bsd_buyer_followups f0
 join bsd_private.buyer_wa_events w on w.source_id=f0.id and w.source='ai_anon_prepared'
 where f0.channel='054' and f0.contact_kind='anonymous' and f0.decision is null
   and exists(select 1 from public.whatsapp_short_links k where k.code=substring(f0.body from '/a/([A-Za-z0-9]{16})') and k.expires_at>now() and k.revoked_at is null)
 order by f0.created_at desc limit 1;
 begin
 select id into strict mid from public.matches where buyer_id=f.buyer_id and business_id=f.business_ids[1];
 select count(*) into old_count from public.matches where buyer_id=f.buyer_id and business_id=f.business_ids[1];
 insert into public.bsd_buyer_followups(id,owner_id,buyer_id,business_ids,channel,body,contact_kind)
 values(n,f.owner_id,f.buyer_id,f.business_ids,'054',f.body,'contact');
 if (select contact_kind from public.bsd_buyer_followups where id=n)<>'anonymous' then raise exception 'Legacy handoff not normalized';end if;
 if not exists(select 1 from bsd_private.buyer_wa_events w join public.business_outreach_events e on e.id=w.event_id where w.source='ai_anon_prepared' and w.source_id=n and w.match_id=mid and e.visible_to_owner and e.stage='הוכנה פנייה') then raise exception 'Prepared event missing';end if;
 if (select count(*) from public.matches where buyer_id=f.buyer_id and business_id=f.business_ids[1])<>old_count then raise exception 'Duplicate match';end if;
 if exists(select 1 from public.anon_distributions where id=n) then raise exception 'False confirmed send';end if;
 insert into public.bsd_buyer_followups(id,owner_id,buyer_id,business_ids,channel,body,contact_kind)
 values(plain,f.owner_id,f.buyer_id,f.business_ids,'054','Synthetic ordinary contact','contact');
 if (select contact_kind from public.bsd_buyer_followups where id=plain)<>'contact' then raise exception 'Unrelated contact was changed';end if;
 update public.bsd_buyer_followups set decision='confirmed' where id=n;
 if not exists(select 1 from public.anon_distributions where id=n and match_id=mid and delivery_status='sent') then raise exception 'Confirmation not recorded';end if;
 if not exists(select 1 from public.bsd_wa_outreach_report(f.business_ids[1],current_date-6,current_date) d where d.match_id=mid and d.kind='summary') then raise exception 'Missing confirmed weekly record';end if;
 raise sqlstate 'ZP001';
 exception when sqlstate 'ZP001' then null;end;
 if exists(select 1 from public.bsd_buyer_followups where id in(n,plain)) then raise exception 'Rollback failed';end if;
end $test$;