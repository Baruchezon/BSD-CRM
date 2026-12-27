-- The admin workspace invokes this view as the signed-in user. A match on its
-- own proves interest only. Preserve unknown dates and transfers before a status change.
create view public.bsd_buyer_transfers with (security_invoker=true) as
with scoped as (
  select * from public.matches where buyer_id is not null and business_id is not null
    and counterparty_type is distinct from 'broker'
), evidence as (
  select m.buyer_id,m.business_id,s.at_time
  from scoped m cross join lateral (values
    (m.material_sent_at),(m.vip_email_sent_at),
    (case when m.last_action ~ '^(נשלחו לקונה .+ קבצים:|נשלח לקונה תקציר אנונימי)' then m.last_action_at end)
  ) s(at_time) where s.at_time is not null
  union all
  select buyer_id,business_id,null::timestamptz from scoped
  where status in ('מידע ראשוני נשלח','תקציר נשלח','חומרים מלאים נשלחו','חומר מורחב נשלח','נשלח לקונה','נשלחו מסמכים לאחר חתימת הסכם')
    or match_source='שליחת תקציר אנונימי' or match_source like 'אוטומטי - נשלחו קבצים ב%'
    or last_action ~ '^(נשלחו לקונה .+ קבצים:|נשלח לקונה תקציר אנונימי)'
  union all
  select buyer_id,business_id,sent_at from public.anon_distributions
    where delivery_status='sent' and buyer_id is not null and business_id is not null
  union all
  select m.buyer_id,m.business_id,h.changed_at from scoped m
    join public.match_status_history h on h.match_id=m.id
    where h.status in ('מידע ראשוני נשלח','תקציר נשלח','חומרים מלאים נשלחו','חומר מורחב נשלח',
      'נשלח לקונה','נשלח לקונה - ממתין לתגובה (אנונימי)','נשלחו מסמכים לאחר חתימת הסכם')
  union all
  select m.buyer_id,m.business_id,a.occurred_at from scoped m
    join public.match_activity_log a on a.match_id=m.id
    where a.deleted_at is null and a.action_type in ('תקציר אנונימי נשלח','מידע ראשוני נשלח','מסמך הזדמנות למשקיע נשלח')
)
select buyer_id,business_id,max(at_time) as sent_at from evidence
where public.is_admin() and public.is_active_user()
group by buyer_id,business_id;
revoke all on public.bsd_buyer_transfers from public,anon,authenticated;
grant select on public.bsd_buyer_transfers to authenticated;

-- One immutable selection for each attempt. For 077 the id is also the
-- provider integration's client_request_id. Only its live receipt proves sending.
create table public.bsd_buyer_followups (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles(id),
  buyer_id uuid not null references public.leads(id),
  business_ids uuid[] not null check (cardinality(business_ids)>0 and array_position(business_ids,null) is null),
  channel text not null check (channel in ('054','077')),
  body text not null check (char_length(trim(body)) between 1 and 1600),
  created_at timestamptz not null default now(),
  decision text check ((channel='054' and decision in ('confirmed','cancelled')) or
                       (channel='077' and decision='submitted')),
  decided_at timestamptz
);
create index bsd_buyer_followups_buyer on public.bsd_buyer_followups(buyer_id,created_at desc);
alter table public.bsd_buyer_followups enable row level security;
revoke all on public.bsd_buyer_followups from public,anon,authenticated;
grant select,insert(id,buyer_id,business_ids,channel,body),update(decision)
  on public.bsd_buyer_followups to authenticated;
create policy admin_history on public.bsd_buyer_followups for select to authenticated
 using (public.is_admin() and public.is_active_user());
create policy admin_start on public.bsd_buyer_followups for insert to authenticated
 with check (owner_id=auth.uid() and public.is_admin() and public.is_active_user()
   and exists (select from public.leads l where l.id=bsd_buyer_followups.buyer_id and not l.is_archived and not l.is_test
     and l.type='buyer' and l.lead_side is distinct from 'seller'
     and (l.whatsapp_opt_out_at is null or l.whatsapp_opt_in_at>l.whatsapp_opt_out_at)));
create policy admin_decide on public.bsd_buyer_followups for update to authenticated
 using (owner_id=auth.uid() and public.is_admin() and public.is_active_user() and decision is null)
 with check (owner_id=auth.uid() and public.is_admin() and public.is_active_user() and decision is not null);

create function public.bsd_note_buyer_followup() returns trigger
language plpgsql security invoker set search_path='' as $$
declare labels text;
begin
  new.decided_at:=now();
  if new.decision='cancelled' then return new; end if;
  if new.channel='077' and not exists (
    select from public.whatsapp_messages w where w.client_request_id=new.id and w.lead_id=new.buyer_id
      and w.direction='outbound' and not w.is_test and w.status in ('accepted','sent','delivered','read')
  ) then raise exception 'No provider acknowledgement'; end if;
  select string_agg(coalesce(nullif(b.internal_name,''),b.anon_display_name,'עסק') ||
      coalesce(' ('||b.business_number||')',''),', ' order by b.id)
    into labels from public.businesses b where b.id=any(new.business_ids);
  insert into public.record_notes(table_name,record_id,author_id,note_text)
  values ('leads',new.buyer_id,auth.uid(),
    case when new.channel='054' then 'מעקב קונים · אישרתי שליחה בוואטסאפ 054'
         else 'מעקב קונים · הבקשה התקבלה בוואטסאפ 077. מצב המסירה בשיחה' end
    || chr(10) || coalesce(labels,'') || chr(10) || new.body);
  return new;
end $$;
revoke all on function public.bsd_note_buyer_followup() from public,anon,authenticated;
create trigger note_buyer_followup before update of decision on public.bsd_buyer_followups
for each row execute function public.bsd_note_buyer_followup();
