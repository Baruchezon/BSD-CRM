
-- Lead intake classification: service-only durable queue and immutable audit.
create table public.bsd_lead_classification_jobs (
 lead_id uuid primary key references public.leads(id) on delete cascade,
 generation bigint not null default 1,
 state text not null default 'pending' check(state in ('pending','running','done','retry','review')),
 attempts integer not null default 0,
 queued_at timestamptz not null default now(),
 started_at timestamptz, finished_at timestamptz, error_code text
);
create table public.bsd_lead_classification_audit (
 id bigint generated always as identity primary key,
 lead_id uuid not null, generation bigint not null,
 before_fields jsonb not null, applied_patch jsonb not null,
 classified_at timestamptz not null default now()
);
create table public.bsd_lead_classification_config (
 key text primary key, value text not null
);
alter table public.bsd_lead_classification_jobs enable row level security;
alter table public.bsd_lead_classification_audit enable row level security;
alter table public.bsd_lead_classification_config enable row level security;
revoke all on public.bsd_lead_classification_jobs,public.bsd_lead_classification_audit,public.bsd_lead_classification_config from public,anon,authenticated;
grant select,insert,update,delete on public.bsd_lead_classification_jobs to service_role;
grant select,insert on public.bsd_lead_classification_audit to service_role;
grant select on public.bsd_lead_classification_config to service_role;
grant usage,select on sequence public.bsd_lead_classification_audit_id_seq to service_role;
create index bsd_lead_classification_pending on public.bsd_lead_classification_jobs(state,queued_at);
alter table public.leads drop constraint leads_lead_call_status_check;
alter table public.leads add constraint leads_lead_call_status_check check(lead_call_status in ('not_contacted','no_answer','awaiting_answer','contact_established','spoken','contacted_followup','meeting_set','meeting_held','meeting_cancelled','meeting_pending'));
create function bsd_private.enqueue_lead_classification() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if coalesce(new.is_test,false) then return new; end if;
 if tg_op='UPDATE' then
   if (new.notes,new.pre_research,new.meeting_summary,new.intake_conversation_summary,new.intake_customer_wants,new.intake_important_details,new.requested_field,new.requested_area,new.requested_categories,new.business_name,new.business_field,new.budget)
     is not distinct from (old.notes,old.pre_research,old.meeting_summary,old.intake_conversation_summary,old.intake_customer_wants,old.intake_important_details,old.requested_field,old.requested_area,old.requested_categories,old.business_name,old.business_field,old.budget) then return new; end if;
 end if;
 insert into public.bsd_lead_classification_jobs(lead_id) values(new.id)
 on conflict(lead_id) do update set generation=bsd_lead_classification_jobs.generation+1,state='pending',attempts=0,queued_at=now(),started_at=null,finished_at=null,error_code=null;
 return new;
end $$;
revoke all on function bsd_private.enqueue_lead_classification() from public,anon,authenticated;
create trigger bsd_lead_intake_classification_enqueue after insert or update of notes,pre_research,meeting_summary,intake_conversation_summary,intake_customer_wants,intake_important_details,requested_field,requested_area,requested_categories,business_name,business_field,budget on public.leads for each row execute function bsd_private.enqueue_lead_classification();
create function public.bsd_apply_lead_classification(p_id uuid,p_generation bigint,p_updated_at timestamptz,p_patch jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare l public.leads; j public.bsd_lead_classification_jobs; actual jsonb;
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
   if l.lead_call_status in ('not_contacted','awaiting_answer') and p_patch->>'lead_call_status' in ('spoken','no_answer','contact_established','meeting_held','meeting_cancelled','meeting_pending') then actual:=actual||jsonb_build_object('lead_call_status',p_patch->>'lead_call_status'); end if;
   -- A historical contact date is never invented; the existing match logging trigger
   -- must not be invoked by changing to a status that stamps a current date.
   if l.handling_status='לא טופל' and p_patch->>'handling_status' in ('טופל','לחזור עם תשובה') then actual:=actual||jsonb_build_object('handling_status',p_patch->>'handling_status'); end if;
 end if;
 insert into public.bsd_lead_classification_audit(lead_id,generation,before_fields,applied_patch) values(p_id,p_generation,jsonb_build_object('notes',l.notes,'pre_research',l.pre_research,'intake_conversation_summary',l.intake_conversation_summary,'intake_customer_wants',l.intake_customer_wants,'intake_important_details',l.intake_important_details,'lead_call_status',l.lead_call_status,'handling_status',l.handling_status,'last_call_at',l.last_call_at),actual);
 if actual<>'{}'::jsonb then
 update public.leads set
  intake_conversation_summary=case when actual?'intake_conversation_summary' then actual->>'intake_conversation_summary' else l.intake_conversation_summary end,
  intake_customer_wants=case when actual?'intake_customer_wants' then actual->>'intake_customer_wants' else l.intake_customer_wants end,
  intake_important_details=case when actual?'intake_important_details' then actual->>'intake_important_details' else l.intake_important_details end,
  pre_research=case when actual?'pre_research' then actual->>'pre_research' else l.pre_research end,
  lead_call_status=coalesce(actual->>'lead_call_status',l.lead_call_status),
  handling_status=coalesce(actual->>'handling_status',l.handling_status)
 where id=p_id;
 end if;
 update public.bsd_lead_classification_jobs set state='done',finished_at=now(),error_code=null where lead_id=p_id;
 return true;
end $$;
revoke all on function public.bsd_apply_lead_classification(uuid,bigint,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.bsd_apply_lead_classification(uuid,bigint,timestamptz,jsonb) to service_role;
insert into public.bsd_lead_classification_jobs(lead_id) select id from public.leads where not coalesce(is_test,false) on conflict do nothing;
do $$ declare t text:=encode(extensions.gen_random_bytes(32),'hex'); begin
 perform vault.create_secret(t,'BSD_LEAD_CLASSIFICATION_WORKER','Dedicated credential for scheduled lead classification worker');
 insert into public.bsd_lead_classification_config values('token_sha256',encode(extensions.digest(t,'sha256'),'hex'));
end $$;
