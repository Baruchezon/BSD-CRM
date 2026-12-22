-- Connect360 follow-up workspace. Additive only; no customer rows modified by migration.
create table public.bsd_followup_control (
 owner_id uuid not null references public.profiles(id), record_table text not null check(record_table in ('leads','businesses','brokers')), record_id uuid not null,
 followup_status text, review_after date, agreement_mode text not null default 'active' check(agreement_mode in ('active','paused','stopped')),
 agreement_until date, updated_at timestamptz not null default now(), primary key(owner_id,record_table,record_id)
);
create table public.bsd_followup_operations (
 id uuid primary key, owner_id uuid not null references public.profiles(id), record_table text not null, record_id uuid not null,
 action text not null, note_id uuid references public.record_notes(id) on delete set null, task_id uuid references public.tasks(id) on delete set null,
 calendar_state text not null default 'none' check(calendar_state in ('none','pending','synced','error')), calendar_event_id text, calendar_error text,
 created_at timestamptz not null default now(), check(record_table in ('leads','businesses','brokers'))
);
create table public.bsd_followup_calendar (
 owner_id uuid not null references public.profiles(id), event_id text not null, title text not null, start_at timestamptz not null, end_at timestamptz not null,
 location text, event_url text, synced_at timestamptz not null default now(), primary key(owner_id,event_id)
);
create table public.bsd_followup_calendar_sync (
 owner_id uuid primary key references public.profiles(id), synced_at timestamptz, error text
);
alter table public.bsd_followup_control enable row level security;
alter table public.bsd_followup_operations enable row level security;
alter table public.bsd_followup_calendar enable row level security;
alter table public.bsd_followup_calendar_sync enable row level security;
revoke all on public.bsd_followup_control,public.bsd_followup_operations,public.bsd_followup_calendar,public.bsd_followup_calendar_sync from public,anon,authenticated;
grant select,insert,update on public.bsd_followup_control to authenticated;
grant select,insert,update on public.bsd_followup_operations to authenticated;
grant select on public.bsd_followup_calendar,public.bsd_followup_calendar_sync to authenticated;
grant all on public.bsd_followup_control,public.bsd_followup_operations,public.bsd_followup_calendar,public.bsd_followup_calendar_sync to service_role;
create policy followup_own on public.bsd_followup_control for all to authenticated using (owner_id=auth.uid() and public.is_active_user() and public.is_admin()) with check(owner_id=auth.uid() and public.is_active_user() and public.is_admin());
create policy followup_own on public.bsd_followup_operations for all to authenticated using (owner_id=auth.uid() and public.is_active_user() and public.is_admin()) with check(owner_id=auth.uid() and public.is_active_user() and public.is_admin());
create policy followup_own on public.bsd_followup_calendar for select to authenticated using (owner_id=auth.uid() and public.is_active_user() and public.is_admin());
create policy followup_own on public.bsd_followup_calendar_sync for select to authenticated using (owner_id=auth.uid() and public.is_active_user() and public.is_admin());
create index bsd_followup_calendar_pending on public.bsd_followup_operations(owner_id,created_at) where calendar_state in ('pending','error');
-- One transactional action: actual record, note, linked task, calendar outbox and review state.
create function public.bsd_followup_apply(p_request uuid,p_table text,p_id uuid,p_action text,p_note text default '',p_due date default null,p_time time default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare u uuid:=auth.uid(); r jsonb; after_r jsonb; op public.bsd_followup_operations%rowtype; n uuid; t uuid; ctl public.bsd_followup_control%rowtype; msg text; call_status text; handling text; archived boolean; taskname text; label text;
begin
 if u is null or not public.is_active_user() or not public.is_admin() then raise exception 'אין הרשאה'; end if;
 if p_request is null or p_id is null or p_table not in ('leads','businesses','brokers') or p_action not in ('note','spoken','no_answer','awaiting','meeting_set','meeting_held','not_interested','archive','restore','remind','defer','agreement_pause','agreement_stop','agreement_resume') then raise exception 'פעולה לא תקינה'; end if;
 if length(coalesce(p_note,''))>8000 then raise exception 'ההערה ארוכה מדי'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into op from public.bsd_followup_operations where id=p_request;
 if found then
   if op.record_table<>p_table or op.record_id<>p_id or op.action<>p_action then raise exception 'מזהה פעולה כבר בשימוש'; end if;
   return jsonb_build_object('ok',true,'id',p_id,'operation',op.id,'note_id',op.note_id,'task_id',op.task_id,'calendar_state',op.calendar_state,'replayed',true);
 end if;
 execute format('select to_jsonb(x) from public.%I x where id=$1 for update',p_table) into r using p_id;
 if r is null or coalesce((r->>'is_test')::boolean,false) then raise exception 'הכרטיס אינו זמין'; end if;
 archived:=coalesce((r->>'is_archived')::boolean,false);
 if archived and p_action not in ('restore','note') then raise exception 'הכרטיס בארכיון'; end if;
 if p_action='restore' and not archived then raise exception 'הכרטיס אינו בארכיון'; end if;
 if p_action in ('remind','defer','agreement_pause') and (p_due is null or p_due<(now() at time zone 'Asia/Jerusalem')::date or p_due>(now() at time zone 'Asia/Jerusalem')::date+366) then raise exception 'נדרש תאריך עתידי תקין'; end if;
 if p_action in ('agreement_pause','agreement_stop','agreement_resume') and r->>'agreement_status' is distinct from 'נשלח הסכם לחתימה' then raise exception 'ההסכם כבר אינו ממתין'; end if;
 if p_action in ('archive','not_interested') and length(trim(coalesce(p_note,'')))=0 then raise exception 'נדרשת סיבה'; end if;
 label:=case p_action when 'spoken' then 'התקיימה שיחה' when 'no_answer' then 'אין מענה' when 'awaiting' then 'ממתין לתשובה' when 'meeting_set' then 'נקבעה פגישה' when 'meeting_held' then 'התקיימה פגישה' when 'not_interested' then 'לא מעוניין' when 'archive' then 'העברה לארכיון' when 'restore' then 'החזרה מהארכיון' when 'remind' then 'תזכורת להתקשרות' when 'defer' then 'דחיית מעקב' when 'agreement_pause' then 'השהיית מעקב הסכם' when 'agreement_stop' then 'הפסקת מעקב הסכם' when 'agreement_resume' then 'חידוש מעקב הסכם' else 'הערה' end;
 msg:=trim(coalesce(p_note,''));
 if p_action='note' and msg='' then raise exception 'הערה ריקה'; end if;
 if p_action in ('archive','restore') then
  if p_table='businesses' and p_action='restore' and r->>'listing_status' in ('sold','removed') then raise exception 'יש להחזיר עסק שנמכר או הוסר דרך כרטיס העסק'; end if;
  if p_action='archive' then execute format('update public.%I set is_archived=true,archive_reason=$2 where id=$1 returning to_jsonb(%I)',p_table,p_table) into after_r using p_id,msg;
  elsif p_table='leads' then update public.leads set is_archived=false,website_intake_stage=null where id=p_id returning to_jsonb(leads) into after_r;
  elsif p_table='businesses' then update public.businesses set is_archived=false,listing_status='active' where id=p_id returning to_jsonb(businesses) into after_r;
  else update public.brokers set is_archived=false where id=p_id returning to_jsonb(brokers) into after_r; end if;
  if after_r is null or (after_r->>'is_archived')::boolean is distinct from (p_action='archive') then raise exception 'הארכיון לא עודכן'; end if;
 elsif p_table='leads' and p_action in ('spoken','no_answer','awaiting','meeting_set','meeting_held','not_interested','remind','defer') then
  call_status:=case p_action when 'spoken' then 'spoken' when 'no_answer' then 'no_answer' when 'awaiting' then 'awaiting_answer' when 'meeting_set' then 'meeting_set' when 'meeting_held' then 'meeting_held' else null end;
  handling:=case p_action when 'spoken' then 'טופל' when 'meeting_set' then 'טופל' when 'meeting_held' then 'טופל' when 'not_interested' then 'סטנד ביי' when 'no_answer' then 'לחזור עם תשובה' when 'awaiting' then 'לחזור עם תשובה' else null end;
  update public.leads set lead_call_status=coalesce(call_status,lead_call_status),handling_status=coalesce(handling,handling_status),last_call_at=case when p_action='spoken' then now() else last_call_at end,next_call_due=case when p_action in ('remind','defer') then p_due else next_call_due end where id=p_id returning to_jsonb(leads) into after_r;
  if after_r is null or (call_status is not null and after_r->>'lead_call_status' is distinct from call_status) or (p_action in ('remind','defer') and after_r->>'next_call_due' is distinct from p_due::text) then raise exception 'הכרטיס לא עודכן'; end if;
 end if;
 insert into public.record_notes(table_name,record_id,author_id,note_text) values (p_table,p_id,u,'מרכז מעקב: '||label||case when p_due is not null then ' | '||p_due::text else '' end||case when msg<>'' then E'\n'||msg else '' end) returning id into n;
 if n is null then raise exception 'ההערה לא נשמרה'; end if;
 insert into public.bsd_followup_control(owner_id,record_table,record_id) values(u,p_table,p_id) on conflict do nothing;
 update public.bsd_followup_control set followup_status=case when p_action in ('spoken','no_answer','awaiting','meeting_set','meeting_held','not_interested','restore','archive') then label else followup_status end,
 review_after=case when p_action='defer' then p_due when p_action in ('spoken','no_answer','awaiting','restore','remind') then null else review_after end,
 agreement_mode=case p_action when 'agreement_pause' then 'paused' when 'agreement_stop' then 'stopped' when 'agreement_resume' then 'active' else agreement_mode end,
 agreement_until=case when p_action='agreement_pause' then p_due when p_action in ('agreement_stop','agreement_resume') then null else agreement_until end,updated_at=now()
 where owner_id=u and record_table=p_table and record_id=p_id returning * into ctl;
 if not found then raise exception 'מצב המעקב לא נשמר'; end if;
 if p_action in ('remind','defer') then
  taskname:='לחזור אל '||coalesce(nullif(r->>'full_name',''),nullif(r->>'owner_name',''),r->>'internal_name','לקוח');
  insert into public.tasks(title,related_type,related_id,due_date,due_time,status,priority,assigned_to,created_by,description,source,dedupe_key)
  values(taskname,case p_table when 'leads' then 'lead' when 'businesses' then 'business' else null end,case when p_table='brokers' then null else p_id end,p_due,p_time,'פתוחה','רגילה',u,u,msg,'manual','bsd_followup:'||p_request::text) returning id into t;
  if t is null then raise exception 'התזכורת לא נשמרה'; end if;
 end if;
 insert into public.bsd_followup_operations(id,owner_id,record_table,record_id,action,note_id,task_id,calendar_state) values (p_request,u,p_table,p_id,p_action,n,t,case when t is null then 'none' else 'pending' end) returning * into op;
 return jsonb_build_object('ok',true,'id',p_id,'operation',op.id,'note_id',n,'task_id',t,'calendar_state',op.calendar_state,'control',to_jsonb(ctl));
end $$;
revoke all on function public.bsd_followup_apply(uuid,text,uuid,text,text,date,time) from public,anon;
grant execute on function public.bsd_followup_apply(uuid,text,uuid,text,text,date,time) to authenticated;

