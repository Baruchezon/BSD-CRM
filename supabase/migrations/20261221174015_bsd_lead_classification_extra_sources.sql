create or replace function public.bsd_apply_lead_classification(p_id uuid,p_generation bigint,p_updated_at timestamptz,p_patch jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare l public.leads; j public.bsd_lead_classification_jobs; actual jsonb; linked_call_at timestamptz;
begin
 select * into l from public.leads where id=p_id for update;
 if not found or coalesce(l.is_test,false) then return false; end if;
 select * into j from public.bsd_lead_classification_jobs where lead_id=p_id for update;
 if not found or j.generation<>p_generation or j.state<>'running' or l.updated_at is distinct from p_updated_at then
   if j.generation=p_generation and j.state='running' then update public.bsd_lead_classification_jobs set state='pending',started_at=null where lead_id=p_id; end if;
   return false;
 end if;
 actual:=p_patch - 'lead_call_status' - 'handling_status';
 if not coalesce(l.is_archived,false) then
   if l.lead_call_status in ('not_contacted','awaiting_answer','no_answer') and p_patch->>'lead_call_status' in ('spoken','no_answer','contact_established','contacted_followup','meeting_set','meeting_held','meeting_cancelled','meeting_pending') then actual:=actual||jsonb_build_object('lead_call_status',p_patch->>'lead_call_status'); end if;
   -- The historical correction is not itself a new phone call.
   if actual->>'lead_call_status' in ('spoken','contacted_followup','meeting_set','meeting_held') then
     select max(started_at) into linked_call_at from public.phone_calls where lead_id=p_id and answered is true and coalesce(duration_sec,0)>0 and not coalesce(is_test,false) and (nullif(trim(ai_gist),'') is not null or nullif(trim(ai_body),'') is not null);
     if linked_call_at is not null and (l.last_call_at is null or linked_call_at>l.last_call_at) then actual:=actual||jsonb_build_object('last_call_at',linked_call_at); end if;
   end if;
   if l.handling_status='לא טופל' and p_patch->>'handling_status' in ('טופל','לחזור עם תשובה') then actual:=actual||jsonb_build_object('handling_status',p_patch->>'handling_status'); end if;
 end if;
 insert into public.bsd_lead_classification_audit(lead_id,generation,before_fields,applied_patch) values(p_id,p_generation,jsonb_build_object('notes',l.notes,'pre_research',l.pre_research,'intake_conversation_notes',l.intake_conversation_notes,'intake_conversation_summary',l.intake_conversation_summary,'intake_customer_wants',l.intake_customer_wants,'intake_important_details',l.intake_important_details,'lead_call_status',l.lead_call_status,'handling_status',l.handling_status,'last_call_at',l.last_call_at),actual);
 if actual<>'{}'::jsonb then
 perform set_config('bsd.classifier_historic_correction','true',true);
 update public.leads set
  intake_conversation_summary=case when actual?'intake_conversation_summary' then actual->>'intake_conversation_summary' else l.intake_conversation_summary end,
  intake_customer_wants=case when actual?'intake_customer_wants' then actual->>'intake_customer_wants' else l.intake_customer_wants end,
  intake_important_details=case when actual?'intake_important_details' then actual->>'intake_important_details' else l.intake_important_details end,
  intake_conversation_notes=case when actual?'intake_conversation_notes' then actual->>'intake_conversation_notes' else l.intake_conversation_notes end,
  pre_research=case when actual?'pre_research' then actual->>'pre_research' else l.pre_research end,
  lead_call_status=coalesce(actual->>'lead_call_status',l.lead_call_status),
  handling_status=coalesce(actual->>'handling_status',l.handling_status),
  last_call_at=coalesce((actual->>'last_call_at')::timestamptz,l.last_call_at)
 where id=p_id;
 perform set_config('bsd.classifier_historic_correction','false',true);
 end if;
 update public.bsd_lead_classification_jobs set state='done',finished_at=now(),error_code=null where lead_id=p_id;
 return true;
end $$;


create or replace function bsd_private.enqueue_lead_extra_classification() returns trigger language plpgsql security definer set search_path='' as $$
declare lid uuid;
begin
 if tg_table_name='record_notes' then
  if new.table_name is distinct from 'leads' or nullif(trim(new.note_text),'') is null then return new; end if;
  if tg_op='UPDATE' then if new.note_text is not distinct from old.note_text and new.record_id is not distinct from old.record_id then return new; end if; end if;
  lid:=new.record_id;
 elsif tg_table_name='phone_calls' then
  if coalesce(new.is_test,false) or new.answered is distinct from true or (nullif(trim(new.ai_body),'') is null and nullif(trim(new.ai_gist),'') is null) then return new; end if;
  if tg_op='UPDATE' then if (new.lead_id,new.ai_gist,new.ai_body,new.answered,new.started_at) is not distinct from (old.lead_id,old.ai_gist,old.ai_body,old.answered,old.started_at) then return new; end if; end if;
  lid:=new.lead_id;
 elsif tg_table_name='leads' then
  if new.intake_conversation_notes is not distinct from old.intake_conversation_notes then return new; end if;
  lid:=new.id;
 end if;
 if lid is null or not exists(select 1 from public.leads l where l.id=lid and not coalesce(l.is_test,false)) then return new; end if;
 insert into public.bsd_lead_classification_jobs(lead_id) values(lid)
 on conflict(lead_id) do update set generation=bsd_lead_classification_jobs.generation+1,state='pending',attempts=0,queued_at=now(),started_at=null,finished_at=null,error_code=null;
 return new;
end $$;
revoke all on function bsd_private.enqueue_lead_extra_classification() from public,anon,authenticated;
create trigger bsd_lead_classification_record_note after insert or update of note_text,record_id on public.record_notes for each row execute function bsd_private.enqueue_lead_extra_classification();
create trigger bsd_lead_classification_phone_summary after insert or update of lead_id,ai_gist,ai_body,answered,started_at on public.phone_calls for each row execute function bsd_private.enqueue_lead_extra_classification();
create trigger bsd_lead_classification_secondary_research after update of intake_conversation_notes on public.leads for each row execute function bsd_private.enqueue_lead_extra_classification();
update public.bsd_lead_classification_jobs j set generation=generation+1,state='pending',attempts=0,queued_at=now(),started_at=null,finished_at=null,error_code=null
where state='done' and exists(select 1 from public.leads l where l.id=j.lead_id and (nullif(trim(l.intake_conversation_notes),'') is not null or exists(select 1 from public.record_notes n where n.table_name='leads' and n.record_id=l.id)));
