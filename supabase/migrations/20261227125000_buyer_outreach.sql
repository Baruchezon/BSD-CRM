-- One internal mapping per confirmed action and business. No client access.
create table bsd_private.buyer_wa_events (
 source text not null, source_id uuid not null, business_id uuid not null,
 buyer_id uuid not null, match_id uuid not null, outreach_id uuid not null,
 event_id uuid not null, request_ids uuid[] not null default '{}',
 happened_at timestamptz not null, primary key(source,source_id,business_id)
);
alter table bsd_private.buyer_wa_events enable row level security;
revoke all on bsd_private.buyer_wa_events from public,anon,authenticated;
create index buyer_wa_match_idx on bsd_private.buyer_wa_events(match_id,happened_at desc);
create index buyer_wa_request_idx on bsd_private.buyer_wa_events using gin(request_ids);
alter table public.anon_distributions add column wa_request_ids uuid[];
-- New followups can also originate from a smart suggestion without a prior transfer.
alter table public.bsd_buyer_followups add column contact_kind text not null default 'followup'
 check(contact_kind in ('followup','contact'));

create function bsd_private.track_buyer_wa() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 lid uuid; bid uuid; mids uuid[]; actor uuid; firstn text; line text; details text; segment text;
 mid uuid; oid_ uuid; evt uuid; ts timestamptz; category text; label text; summary text;
 requests uuid[]:='{}'; is_file boolean:=tg_table_name='anon_distributions'; multi boolean; new_contact boolean:=false;
begin
 if is_file then
   if new.channel<>'whatsapp' or new.delivery_status<>'sent' or new.buyer_id is null then return new; end if;
   lid:=new.buyer_id; mids:=array[new.business_id]; actor:=new.sender_user_id; ts:=new.sent_at;
   line:=case when new.message like '%· 077 ·%' then '077' when new.message like '%· 054 ·%' then '054' else '' end;
   details:=coalesce(new.message,new.subject,'תקציר אנונימי');
   select coalesce(array_agg(distinct w.client_request_id),'{}') into requests from public.whatsapp_messages w
     where w.lead_id=lid and w.client_request_id=any(new.wa_request_ids) and w.direction='outbound'
     and not w.is_test and w.sent_by=actor and w.created_at>=now()-interval '1 hour';
 else
   if new.decision is null or new.decision not in ('confirmed','submitted') then return new; end if;
   lid:=new.buyer_id; mids:=new.business_ids; actor:=new.owner_id; ts:=coalesce(new.decided_at,now());
   line:=new.channel; details:=new.body; new_contact:=new.contact_kind='contact';
   if line='077' then requests:=array[new.id]; end if;
 end if;
 multi:=cardinality(mids)>1;
 select split_part(btrim(coalesce(nullif(trim(l.first_name),''),l.full_name,'')),' ',1) into firstn
 from public.leads l where l.id=lid and not l.is_test and l.type='buyer' and l.lead_side is distinct from 'seller';
 if not found then return new; end if;
 if firstn!~'^[a-zA-Zא-ת]{2,24}$' or firstn in ('ללא','לא','לקוח','קונה') then firstn:='קונה מהמאגר'; end if;
 segment:=case when exists(select 1 from public.business_alert_subscribers s where lid in (s.buyer_id,s.lead_id,s.crm_lead_id) and s.status='active' and not s.is_test)
  or exists(select 1 from public.vip_accounts a where a.buyer_id=lid and a.status='active' and a.deleted_at is null)
  then 'לקוח VIP' else 'קונה קיים' end;
 category:=case when is_file then 'שליחת תקציר אנונימי' when new_contact then 'פנייה יזומה' else 'פניית מעקב' end;
 foreach bid in array mids loop
   select coalesce(nullif(trim(b.internal_name),''),b.business_number,'עסק') into label from public.businesses b where b.id=bid and not b.is_test;
   if not found then continue; end if;
   perform pg_advisory_xact_lock(hashtextextended(lid::text||bid::text,0));
   if exists(select 1 from bsd_private.buyer_wa_events w where w.source=tg_table_name and w.source_id=new.id and w.business_id=bid) then continue; end if;
   select m.id into mid from public.matches m where m.buyer_id=lid and m.business_id=bid;
   if is_file then
     if new.match_id is not null and new.match_id is distinct from mid then raise exception 'Mismatched buyer and business'; end if;
     if mid is null and not public.has_full_business_access(bid,actor) then raise exception 'Missing authorized match'; end if;
   end if;
   if mid is null then
     insert into public.matches(buyer_id,business_id,status,match_source,created_by,last_action,last_action_at,material_sent_at,material_type)
     values(lid,bid,case when is_file then 'תקציר נשלח' else 'התאמה חדשה' end,'פנייה יזומה לקונה קיים',actor,category||' בוואטסאפ',ts,
       case when is_file then ts end,case when is_file then 'תקציר אנונימי' end)
     on conflict (buyer_id,business_id) do nothing;
     select m.id into strict mid from public.matches m where m.buyer_id=lid and m.business_id=bid;
   end if;
   summary:='תיעוד וואטסאפ · '||line||' · '||category||' · '||label||chr(10)||
     case when multi then 'פנייה משותפת לכמה עסקים. הנוסח המלא בכרטיס הקונה.' else details end;
   insert into public.record_notes(table_name,record_id,author_id,note_text) values('matches',mid,actor,summary);
   if is_file then
     insert into public.record_notes(table_name,record_id,author_id,note_text) values('leads',lid,actor,summary);
   else
     -- The pre-existing trigger already adds a single full note on the buyer.
     insert into public.match_activity_log(match_id,action_type,description,performed_by,visible_to_client)
       values(mid,'פנייה יזומה בוואטסאפ',summary,actor,false);
   end if;
   select o.id into oid_ from public.business_outreach o where o.business_id=bid and o.converted_match_id=mid and o.converted_lead_id=lid and o.channel='וואטסאפ'
      order by o.created_at desc limit 1;
   if oid_ is null then
     insert into public.business_outreach(business_id,contact_name,channel,reason,status,next_step,hidden_from_owner,converted_lead_id,converted_match_id,created_by)
      values(bid,firstn,'וואטסאפ','פנייה יזומה במסגרת העבודה עם מאגר הקונים שלנו.','ממתינים לתשובה','טרם תועדה תגובה. נבדוק אם נדרש מידע נוסף.',false,lid,mid,actor)
      returning id into oid_;
   else
     update public.business_outreach set status='ממתינים לתשובה',next_step='טרם תועדה תגובה לפנייה האחרונה. נבדוק אם נדרש מידע נוסף.',updated_by=actor where id=oid_;
   end if;
   insert into public.business_outreach_events(outreach_id,occurred_on,stage,note,visible_to_owner,created_by)
    values(oid_,(ts at time zone 'Asia/Jerusalem')::date,case when is_file then 'נשלח חומר' else 'פנינו' end,
    'פנייה יזומה ל'||segment||' בוואטסאפ. '||case when is_file then 'נשלח תקציר אנונימי של העסק לעיון.' when new_contact then 'פנינו ישירות בנוגע לעסק.' else 'פנינו שוב לבירור עניין ולהצעת מידע נוסף.' end,true,actor)
    returning id into evt;
   insert into bsd_private.buyer_wa_events values(tg_table_name,new.id,bid,lid,mid,oid_,evt,requests,ts);
 end loop;
 return new;
end $$;
revoke all on function bsd_private.track_buyer_wa() from public,anon,authenticated;
create trigger track_wa_distribution after insert or update of delivery_status on public.anon_distributions
 for each row when(new.channel='whatsapp' and new.delivery_status='sent') execute function bsd_private.track_buyer_wa();
create trigger track_wa_followup after update of decision on public.bsd_buyer_followups
 for each row when(old.decision is null and new.decision in ('confirmed','submitted')) execute function bsd_private.track_buyer_wa();

-- No raw buyer replies, surnames, phone numbers or files in seller-facing events.
create function bsd_private.update_wa_outreach() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 m_id uuid; out_id uuid; response text; step text; stage_ text; failed boolean:=false; src uuid; target_evt uuid;
begin
 if tg_table_name='matches' then
   m_id:=new.id;
   if new.status is distinct from old.status then
     stage_:=case when new.status in ('הקונה לא מעוניין','לא מתאים לקונה') then 'לא מעוניין'
       when new.status='נקבעה פגישה' then 'נקבעה פגישה' end;
   end if;
   if stage_ is null and not (new.status is distinct from old.status and new.status='הקונה מעוניין') and (new.buyer_response is not distinct from old.buyer_response or nullif(trim(new.buyer_response),'') is null) then return new; end if;
 else
   if new.is_test or new.ambiguous_match is true or new.lead_id is null then return new; end if;
   if new.direction='inbound' then
     if nullif(new.context_message_id,'') is null then return new; end if;
     select w.client_request_id into src from public.whatsapp_messages w
      where w.lead_id=new.lead_id and w.direction='outbound' and not w.is_test and w.phone_e164=new.phone_e164
       and w.provider_message_id=new.context_message_id;
   elsif new.direction='outbound' and new.status in ('failed','refused') then
     src:=new.client_request_id;failed:=true;
   else return new; end if;
   if src is null then return new; end if;
   -- A reply to a multi-business message cannot establish a response for any one of them.
   if not failed and (select count(*) from bsd_private.buyer_wa_events where buyer_id=new.lead_id and request_ids @> array[src])<>1 then return new; end if;
 end if;
 for out_id,m_id,target_evt in
   select o.id,o.converted_match_id,w.event_id from public.business_outreach o
   left join bsd_private.buyer_wa_events w on w.outreach_id=o.id and w.request_ids @> array[src]
   where o.channel='וואטסאפ' and o.converted_match_id is not null
    and ((src is null and o.converted_match_id=m_id) or (src is not null and w.source_id is not null
      and not exists(select 1 from bsd_private.buyer_wa_events r where r.outreach_id=o.id and r.happened_at>w.happened_at)))
 loop
   if failed then
     update public.business_outreach_events set visible_to_owner=false where id=target_evt;
     if not exists(select from public.business_outreach_events where outreach_id=out_id and visible_to_owner) then
       update public.business_outreach set hidden_from_owner=true,next_step='הספק דיווח על כשל. יש לבדוק את השיחה.' where id=out_id;
     end if;
     insert into public.record_notes(table_name,record_id,note_text)
       select k,case when k='matches' then m_id else new.lead_id end,'תיעוד וואטסאפ · 077 · הספק דיווח על כשל בשליחה. יש לבדוק את השיחה.' from (values('leads'),('matches')) t(k);
     continue;
   end if;
   response:=case stage_ when 'לא מעוניין' then 'ההתאמה אינה מתאימה להמשך בשלב זה.' when 'נקבעה פגישה' then 'נקבעה פגישה עם הקונה.' else 'התקבלה תגובה לפנייה.' end;
   step:=case stage_ when 'לא מעוניין' then 'אין המשך טיפול כרגע.' when 'נקבעה פגישה' then 'נעדכן לאחר הפגישה.' else 'התקבלה תגובה. נבדוק את המשך הטיפול מול הקונה.' end;
   update public.business_outreach set status=coalesce(stage_,'פנינו'),next_step=step
     where id=out_id and (next_step is distinct from step or status is distinct from coalesce(stage_,'פנינו'));
   if found then
     insert into public.business_outreach_events(outreach_id,occurred_on,stage,note,visible_to_owner)
      values(out_id,(now() at time zone 'Asia/Jerusalem')::date,coalesce(stage_,'פנינו'),response,true);
     if src is not null then
       insert into public.record_notes(table_name,record_id,note_text) values('matches',m_id,'תיעוד וואטסאפ · 077 · התקבלה תגובה ישירה. תוכן התגובה בשיחה בכרטיס הקונה.');
     end if;
   end if;
 end loop;
 return new;
end $$;
revoke all on function bsd_private.update_wa_outreach() from public,anon,authenticated;
create trigger buyer_wa_match_reply after update of buyer_response,status on public.matches
 for each row when(new.buyer_response is distinct from old.buyer_response or new.status is distinct from old.status)
 execute function bsd_private.update_wa_outreach();
create trigger buyer_wa_direct_reply after insert on public.whatsapp_messages
 for each row when(new.direction='inbound' and new.context_message_id is not null)
 execute function bsd_private.update_wa_outreach();
create trigger buyer_wa_failure after update of status on public.whatsapp_messages
 for each row when(new.direction='outbound' and new.status in ('failed','refused') and old.status is distinct from new.status)
 execute function bsd_private.update_wa_outreach();
