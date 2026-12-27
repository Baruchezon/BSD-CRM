
-- AI anonymous offers: a prepared handoff is not a confirmed WhatsApp send.
alter table public.bsd_buyer_followups drop constraint bsd_buyer_followups_contact_kind_check;
alter table public.bsd_buyer_followups add constraint bsd_buyer_followups_contact_kind_check check(contact_kind in ('followup','contact','anonymous'));
alter table public.business_outreach drop constraint business_outreach_status_check;
alter table public.business_outreach add constraint business_outreach_status_check check(status in ('הוכנה פנייה','פנינו','לא ענה','יחזור','ממתינים לתשובה','ביקש חומר','נשלח חומר','שאלות','נקבעה פגישה','מעוניין — העבר לקונה','לא מעוניין'));
alter table public.business_outreach_events drop constraint business_outreach_events_stage_check;
alter table public.business_outreach_events add constraint business_outreach_events_stage_check check(stage in ('הוכנה פנייה','פנינו','לא ענה','יחזור','ממתינים לתשובה','ביקש חומר','נשלח חומר','שאלות','נקבעה פגישה','מעוניין — העבר לקונה','לא מעוניין'));

create function bsd_private.track_ai_anon_handoff() returns trigger
language plpgsql security definer set search_path='' as $$
declare bid uuid; mid uuid; oid_ uuid; evt uuid; firstn text; segment text; label text; internal_note text; ts timestamptz;
begin
 if cardinality(new.business_ids)<>1 then raise exception 'Anonymous offer requires one business'; end if;
 bid:=new.business_ids[1]; ts:=coalesce(new.decided_at,new.created_at);
 if not public.has_full_business_access(bid,new.owner_id) then raise exception 'Missing authorized business'; end if;
 select coalesce(nullif(trim(b.internal_name),''),b.business_number,'עסק') into label
   from public.businesses b where b.id=bid and not b.is_test;
 if not found then raise exception 'Invalid business'; end if;
 select split_part(btrim(coalesce(nullif(trim(l.first_name),''),l.full_name,'')),' ',1) into firstn
   from public.leads l where l.id=new.buyer_id and not l.is_test and l.type='buyer' and l.lead_side is distinct from 'seller';
 if not found then raise exception 'Invalid buyer'; end if;
 if new.channel='054' and not exists(select 1 from public.whatsapp_short_links l
    where l.code=substring(new.body from '/a/([A-Za-z0-9]{16})') and l.record_id=new.buyer_id
      and l.created_by=new.owner_id and l.kind='file') then raise exception 'Invalid anonymous PDF link'; end if;
 if firstn!~'^[a-zA-Zא-ת]{2,24}$' or firstn in ('ללא','לא','לקוח','קונה') then firstn:='קונה מהמאגר'; end if;
 segment:=case when exists(select 1 from public.business_alert_subscribers s where new.buyer_id in (s.buyer_id,s.lead_id,s.crm_lead_id) and s.status='active' and not s.is_test)
  or exists(select 1 from public.vip_accounts a where a.buyer_id=new.buyer_id and a.status='active' and a.deleted_at is null) then 'לקוח VIP' else 'קונה קיים' end;
 perform pg_advisory_xact_lock(hashtextextended(new.buyer_id::text||bid::text,0));
 select w.match_id,w.outreach_id,w.event_id into mid,oid_,evt from bsd_private.buyer_wa_events w
   where w.source='ai_anon_prepared' and w.source_id=new.id and w.business_id=bid;
 if new.decision='cancelled' then
   if evt is not null then
     update public.business_outreach_events set visible_to_owner=false where id=evt;
     update public.business_outreach set hidden_from_owner=true where id=oid_
       and not exists(select 1 from public.business_outreach_events where outreach_id=oid_ and visible_to_owner);
     insert into public.record_notes(table_name,record_id,author_id,note_text)
       values('matches',mid,new.owner_id,'פנייה יזומה · 054 · הפנייה בוטלה ולא נשלחה.');
   end if;
   return new;
 end if;
 if mid is null then
   insert into public.matches(buyer_id,business_id,status,match_source,created_by,last_action,last_action_at)
     values(new.buyer_id,bid,'התאמה חדשה','פנייה יזומה '||segment,new.owner_id,'הוכנה פנייה בוואטסאפ',new.created_at)
     on conflict(buyer_id,business_id) do nothing;
   select m.id into strict mid from public.matches m where m.buyer_id=new.buyer_id and m.business_id=bid;
 end if;
 if new.decision in ('confirmed','submitted') then
   if evt is not null then update public.business_outreach_events set visible_to_owner=false where id=evt; end if;
   if oid_ is not null then update public.business_outreach set hidden_from_owner=false where id=oid_; end if;
   -- Write the usual distribution event once, even if the browser closed before the receipt.
   update public.matches set
     status=case when status='התאמה חדשה' then 'תקציר נשלח' else status end,
     material_sent_at=case when material_type is null or material_type='תקציר אנונימי' then greatest(material_sent_at,ts) else material_sent_at end,
     material_type=coalesce(material_type,'תקציר אנונימי'),
     last_action=case when last_action_at is null or last_action_at<=ts then 'שליחת תקציר אנונימי בוואטסאפ' else last_action end,
     last_action_at=greatest(last_action_at,ts)
     where id=mid;
   insert into public.anon_distributions(id,business_id,buyer_id,match_id,sender_user_id,subject,message,channel,delivery_status,sent_at,wa_request_ids)
    values(new.id,bid,new.buyer_id,mid,new.owner_id,'תקציר אנונימי','תקציר אנונימי · תיק מכירה בגוגל דרייב · '||new.channel||' · '||new.body,'whatsapp','sent',ts,case when new.channel='077' then array[new.id] else '{}'::uuid[] end)
    on conflict(id) do nothing;
   return new;
 end if;
 if evt is not null then return new; end if;
 internal_note:='פנייה יזומה · '||new.channel||' · הוכנה הודעה עם תקציר אנונימי. השליחה טרם אומתה. · '||label||chr(10)||new.body;
 insert into public.record_notes(table_name,record_id,author_id,note_text) values
   ('matches',mid,new.owner_id,internal_note),('leads',new.buyer_id,new.owner_id,internal_note);
 insert into public.match_activity_log(match_id,action_type,description,performed_by,visible_to_client)
   values(mid,'הוכנה פנייה בוואטסאפ',internal_note,new.owner_id,false);
 select o.id into oid_ from public.business_outreach o where o.business_id=bid and o.converted_match_id=mid
   and o.converted_lead_id=new.buyer_id and o.channel='וואטסאפ' order by o.created_at desc limit 1;
 if oid_ is null then
   insert into public.business_outreach(business_id,contact_name,channel,reason,status,next_step,hidden_from_owner,converted_lead_id,converted_match_id,created_by)
    values(bid,firstn,'וואטסאפ','פנייה יזומה במסגרת העבודה עם מאגר הקונים שלנו.','הוכנה פנייה','שליחת ההודעה טרם אומתה.',false,new.buyer_id,mid,new.owner_id)
    returning id into oid_;
 else
   update public.business_outreach set hidden_from_owner=false,
    status=case when hidden_from_owner then 'הוכנה פנייה' else status end,
    next_step=case when hidden_from_owner then 'שליחת ההודעה טרם אומתה.' else next_step end
    where id=oid_;
 end if;
 insert into public.business_outreach_events(outreach_id,occurred_on,stage,note,visible_to_owner,created_by)
    values(oid_,(new.created_at at time zone 'Asia/Jerusalem')::date,'הוכנה פנייה','פנייה יזומה ל'||segment||' בוואטסאפ. הוכנה הודעה עם תקציר אנונימי. השליחה טרם אומתה.',true,new.owner_id)
    returning id into evt;
 insert into bsd_private.buyer_wa_events values('ai_anon_prepared',new.id,bid,new.buyer_id,mid,oid_,evt,'{}',new.created_at);
 return new;
end $$;
revoke all on function bsd_private.track_ai_anon_handoff() from public,anon,authenticated;
drop trigger track_wa_followup on public.bsd_buyer_followups;
create trigger track_wa_followup after update of decision on public.bsd_buyer_followups
 for each row when(old.decision is null and new.decision in ('confirmed','submitted') and new.contact_kind<>'anonymous') execute function bsd_private.track_buyer_wa();
create trigger track_ai_anon_handoff after insert or update of decision,contact_kind on public.bsd_buyer_followups
 for each row when(new.contact_kind='anonymous') execute function bsd_private.track_ai_anon_handoff();

-- Existing 054 anonymous handoffs are restored with an explicit unverified status.
update public.bsd_buyer_followups f set contact_kind='anonymous'
 where f.channel='054' and f.contact_kind='contact' and f.decision is null and cardinality(f.business_ids)=1
   and f.body ~ 'https://bsd-sale-file-builder.onrender.com/a/[A-Za-z0-9]{16}'
   and exists(select 1 from public.whatsapp_short_links l where l.code=substring(f.body from '/a/([A-Za-z0-9]{16})') and l.record_id=f.buyer_id and l.created_by=f.owner_id and l.kind='file')
   and public.has_full_business_access(f.business_ids[1],f.owner_id);
-- RLS of business_outreach and business_outreach_events applies to the caller.
-- Return one contact per match and only owner-safe facts, never the chat text.
create or replace function public.bsd_wa_outreach_report(p_business_id uuid,p_from date,p_to date)
returns table(match_id uuid,first_name text,contact_day date,touches bigint,vip boolean,kind text,progress text)
language sql stable security invoker set search_path='' as $$
 with contact as (
   select o.converted_match_id mid,o.contact_name,e.occurred_on,e.created_at,e.note,e.stage,
     row_number() over(partition by o.converted_match_id order by e.occurred_on desc,e.created_at desc,e.id) rn,
     count(*) over(partition by o.converted_match_id) total,
     o.id oid_
   from public.business_outreach o join public.business_outreach_events e on o.id=e.outreach_id
   where o.business_id=p_business_id and o.converted_match_id is not null and o.channel='וואטסאפ'
   and o.hidden_from_owner=false and e.visible_to_owner=true and e.occurred_on between p_from and p_to
   and e.stage in ('פנינו','נשלח חומר','הוכנה פנייה') and e.note like 'פנייה יזומה ל%'
 )
 select c.mid,case when split_part(trim(c.contact_name),' ',1)~'^[a-zA-Zא-ת]{2,24}$' then split_part(trim(c.contact_name),' ',1) else 'קונה' end,
   c.occurred_on,c.total,c.note like 'פנייה יזומה ללקוח VIP%',
   case when c.stage='הוכנה פנייה' then 'prepared' when c.stage='נשלח חומר' then 'summary' when c.note like '%פנינו שוב%' then 'followup' else 'contact' end,
   case when c.stage='הוכנה פנייה' then 'unverified' else coalesce((select case when a.stage='לא מעוניין' then 'declined' when a.stage='נקבעה פגישה' then 'meeting'
     when a.stage='לא ענה' then 'no_answer' when a.stage='ממתינים לתשובה' then 'waiting' else 'replied' end
     from public.business_outreach_events a where a.outreach_id=c.oid_ and a.visible_to_owner=true
     and a.occurred_on between c.occurred_on and p_to and a.created_at>c.created_at and coalesce(a.note,'') not like 'פנייה יזומה ל%'
     order by a.occurred_on desc,a.created_at desc limit 1),'waiting') end
 from contact c where rn=1 order by c.occurred_on desc,c.created_at desc
$$;
revoke all on function public.bsd_wa_outreach_report(uuid,date,date) from public,anon;
grant execute on function public.bsd_wa_outreach_report(uuid,date,date) to authenticated,service_role;
create or replace function public.bsd_note_buyer_followup() returns trigger
language plpgsql set search_path='' as $$
declare labels text;
begin
 new.decided_at:=now();
 if new.decision='cancelled' then return new; end if;
 if new.channel='077' and not exists(select 1 from public.whatsapp_messages w where w.client_request_id=new.id and w.lead_id=new.buyer_id and w.direction='outbound' and not w.is_test and w.status in ('accepted','sent','delivered','read')) then raise exception 'No provider acknowledgement'; end if;
 if new.contact_kind='anonymous' then return new; end if;
 select string_agg(coalesce(nullif(b.internal_name,''),b.anon_display_name,'עסק') || coalesce(' ('||b.business_number||')',''),', ' order by b.id) into labels from public.businesses b where b.id=any(new.business_ids);
 insert into public.record_notes(table_name,record_id,author_id,note_text) values ('leads',new.buyer_id,auth.uid(),case when new.channel='054' then 'מעקב קונים · אישרתי שליחה בוואטסאפ 054' else 'מעקב קונים · הבקשה התקבלה בוואטסאפ 077. מצב המסירה בשיחה' end || chr(10) || coalesce(labels,'') || chr(10) || new.body);
 return new;
end $$;
