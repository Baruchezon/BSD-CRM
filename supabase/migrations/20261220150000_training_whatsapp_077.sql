-- Training candidates are separate from leads. Keep access limited to active admins.
alter table public.training_leads
  add column if not exists whatsapp_channel text not null default 'api',
  add column if not exists whatsapp_opt_in boolean not null default false,
  add column if not exists whatsapp_opt_in_at timestamptz,
  add column if not exists whatsapp_opt_out_at timestamptz,
  add column if not exists whatsapp_marketing_opt_in boolean not null default false;

alter table public.whatsapp_messages
  add column if not exists training_lead_id uuid references public.training_leads(id);
create index if not exists whatsapp_messages_training_lead_idx
  on public.whatsapp_messages(training_lead_id,created_at desc);

alter table public.whatsapp_conversations drop constraint if exists whatsapp_conversations_record_table_check;
alter table public.whatsapp_conversations add constraint whatsapp_conversations_record_table_check
  check (record_table in ('leads','businesses','brokers','training_leads'));
alter table public.whatsapp_short_links drop constraint if exists whatsapp_short_links_record_table_check;
alter table public.whatsapp_short_links add constraint whatsapp_short_links_record_table_check
  check (record_table in ('leads','businesses','brokers','training_leads'));
alter table public.wa_delivery_links drop constraint if exists wa_delivery_links_record_table_check;
alter table public.wa_delivery_links add constraint wa_delivery_links_record_table_check
  check (record_table in ('leads','businesses','brokers','training_leads'));

create or replace function public.wa_record_access(p_table text,p_id uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select case
    when auth.uid() is null or p_id is null then false
    when not public.is_active_user() or public.is_viewer_only() then false
    when p_table = 'training_leads' then public.is_admin_or_manager(auth.uid())
      and exists(select 1 from public.training_leads t where t.id=p_id)
    when public.is_admin_or_manager(auth.uid()) then true
    when p_table = 'businesses' then public.has_full_business_access(p_id,auth.uid())
    when p_table = 'leads' then exists(select 1 from public.leads l where l.id=p_id and
      (l.created_by=auth.uid() or l.handled_by=auth.uid())) or public.has_lead_view_access(p_id)
    when p_table = 'brokers' then public.is_broker_viewer() or
      exists(select 1 from public.brokers b where b.id=p_id and
        (b.created_by=auth.uid() or b.handled_by=auth.uid()))
    else false end
$$;

create or replace function public.wa_match_phone(p_e164 text)
returns table(kind text,id uuid,is_archived boolean)
language sql stable security definer set search_path to ''
as $$
  select 'leads'::text,l.id,coalesce(l.is_archived,false) from public.leads l
    where public.bsd_wa_e164(l.phone)=p_e164 or public.bsd_wa_e164(l.phone2)=p_e164
  union all
  select 'businesses'::text,b.id,coalesce(b.is_archived,false) from public.businesses b
    where public.bsd_wa_e164(b.owner_phone)=p_e164
  union all
  select 'brokers'::text,r.id,coalesce(r.is_archived,false) from public.brokers r
    where public.bsd_wa_e164(r.phone)=p_e164
  union all
  select 'training_leads'::text,t.id,coalesce(t.is_archived,false) from public.training_leads t
    where public.bsd_wa_e164(t.phone)=p_e164
$$;

create or replace function public.wa_conversation_access(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select case
    when auth.uid() is null or p_conversation_id is null then false
    when not public.is_active_user() or public.is_viewer_only() then false
    when public.is_admin_or_manager(auth.uid()) then true
    else exists(select 1 from public.whatsapp_conversations c
      where c.id=p_conversation_id and c.record_id is not null
        and public.wa_record_access(c.record_table,c.record_id))
      or exists(select 1 from public.whatsapp_messages m
        where m.conversation_id=p_conversation_id and
          ((m.lead_id is not null and public.wa_record_access('leads',m.lead_id))
          or (m.business_id is not null and public.wa_record_access('businesses',m.business_id))
          or (m.broker_id is not null and public.wa_record_access('brokers',m.broker_id))
          or (m.training_lead_id is not null and public.wa_record_access('training_leads',m.training_lead_id))))
    end
$$;

drop policy if exists whatsapp_messages_select on public.whatsapp_messages;
create policy whatsapp_messages_select on public.whatsapp_messages for select to authenticated
using (public.wa_conversation_access(conversation_id)
  or (lead_id is not null and public.wa_record_access('leads',lead_id))
  or (business_id is not null and public.wa_record_access('businesses',business_id))
  or (broker_id is not null and public.wa_record_access('brokers',broker_id))
  or (training_lead_id is not null and public.wa_record_access('training_leads',training_lead_id)));

create or replace function public.wa_opt_out_by_phone(
 p_e164 text,p_source text default 'whatsapp_stop',p_message_id uuid default null)
returns integer language plpgsql security definer set search_path to ''
as $$
declare n1 integer; n2 integer; n3 integer; n4 integer;
begin
 if p_e164 is null or p_e164 !~ '^[1-9][0-9]{7,14}$' then return 0; end if;
 insert into public.whatsapp_opt_outs(phone_e164,source,message_id)
 values(p_e164,coalesce(p_source,'whatsapp_stop'),p_message_id)
 on conflict(phone_e164) do update set opted_out_at=now(),source=excluded.source,
   message_id=excluded.message_id,cleared_at=null,cleared_by=null,clear_reason=null;
 update public.leads set whatsapp_opt_in=false,whatsapp_marketing_opt_in=false,
   whatsapp_consent_source='whatsapp_stop'
 where (whatsapp_opt_in or whatsapp_marketing_opt_in) and
   (public.bsd_wa_e164(phone)=p_e164 or public.bsd_wa_e164(phone2)=p_e164);
 get diagnostics n1=row_count;
 update public.businesses set whatsapp_opt_in=false,whatsapp_marketing_opt_in=false,
   whatsapp_consent_source='whatsapp_stop'
 where (whatsapp_opt_in or whatsapp_marketing_opt_in) and public.bsd_wa_e164(owner_phone)=p_e164;
 get diagnostics n2=row_count;
 update public.brokers set whatsapp_opt_in=false,whatsapp_marketing_opt_in=false,
   whatsapp_consent_source='whatsapp_stop'
 where (whatsapp_opt_in or whatsapp_marketing_opt_in) and public.bsd_wa_e164(phone)=p_e164;
 get diagnostics n3=row_count;
 update public.training_leads set whatsapp_opt_in=false,whatsapp_marketing_opt_in=false,
   whatsapp_opt_out_at=now()
 where (whatsapp_opt_in or whatsapp_marketing_opt_in) and public.bsd_wa_e164(phone)=p_e164;
 get diagnostics n4=row_count;
 return n1+n2+n3+n4;
end
$$;
