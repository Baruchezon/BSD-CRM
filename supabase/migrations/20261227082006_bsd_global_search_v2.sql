
-- All text is supplied by the caller. These helpers have no table access.
create or replace function public.bsd_search_v2_match(p_fields jsonb,p_q text)
returns boolean language sql immutable parallel safe security invoker set search_path=pg_catalog,public as $$
with p as (select btrim(coalesce(p_q,'')) q, public.crm_search_norm(p_q) qn,
  case when p_q ~ '^[0-9\s+().‐‑–-]+$' then regexp_replace(p_q,'\D','','g') else '' end digits),
f as (select key,coalesce(value,'') v from jsonb_each_text(coalesce(p_fields,'{}'::jsonb)))
select coalesce((select
  case when p.q='' or (p.qn='' and p.digits='') then false
  when p.digits<>'' then exists(select 1 from f where
    strpos(lower(f.v),p.digits)>0 or
    (f.key like '%טלפון%' and (strpos(regexp_replace(f.v,'\D','','g'),p.digits)>0 or
      (length(p.digits)>=5 and strpos(public.crm_search_digits(f.v),public.crm_search_digits(p.q))>0))) or
    (f.key ~ '^(מספר|קוד|מחיר|תקציב)' and strpos(regexp_replace(f.v,'\D','','g'),p.digits)>0))
  else exists(select 1 from f where strpos(lower(f.v),lower(p.q))>0)
    or public.crm_search_q_match(public.crm_search_norm((select string_agg(f.v,' ') from f)),
      public.crm_search_words(p.q),public.crm_search_phrases(p.q))
  end from p),false);
$$;
revoke all on function public.bsd_search_v2_match(jsonb,text) from public,anon;
grant execute on function public.bsd_search_v2_match(jsonb,text) to authenticated,service_role;

create or replace function public.bsd_search_v2_evidence(p_fields jsonb,p_q text)
returns jsonb language sql immutable parallel safe security invoker set search_path=pg_catalog,public as $$
with hits as (
  select f.key,f.value,strpos(lower(f.value),lower(btrim(p_q))) pos,
    case when f.key in ('שם','שם העסק','שם בעל העסק','שם קונה או מתווך','שם משימה','שם נכס או רשומה') then 0
      when f.key like '%טלפון%' or f.key like 'מספר%' or f.key like 'קוד%' then 1 else 2 end priority
  from jsonb_each_text(coalesce(p_fields,'{}'::jsonb)) f
  where nullif(f.value,'') is not null and public.bsd_search_v2_match(jsonb_build_object(f.key,f.value),p_q)
)
select jsonb_build_object('fields',coalesce((select string_agg(key,' · ' order by priority,key) from hits),'כמה שדות ברשומה'),
'excerpt',(select case when key='מספר זיהוי' then null
  when pos>0 then (case when pos>61 then '…' else '' end)||substring(value from greatest(1,pos-60) for 180)||case when length(value)>greatest(1,pos-60)+179 then '…' else '' end
  else null end from hits order by priority,pos desc,key limit 1));
$$;
revoke all on function public.bsd_search_v2_evidence(jsonb,text) from public,anon;
grant execute on function public.bsd_search_v2_evidence(jsonb,text) to authenticated,service_role;

-- Use a separate restricted VIP search helper with the existing return shape.
-- Authorization remains the same; only publicly searchable roster fields are considered.
create or replace function public.bsd_search_v2_subscribers(p_q text,p_limit integer default 15)
returns table(kind text,id uuid,title text,subtitle text,badge text,extra_badge text,is_archived boolean,href text,rank integer,updated_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not exists(select 1 from public.profiles f where f.id=auth.uid() and f.status='active' and f.role in ('admin','manager')) then return; end if;
 return query
 with records as materialized (
   select s.id,coalesce(nullif(btrim(concat_ws(' ',s.first_name,s.last_name)),''),s.email,'נרשם ללא שם') ttl,
   concat_ws(' · ',s.phone,s.region,s.status) sub,s.archived_at is not null arch,
   coalesce(s.updated_at,s.created_at) upd,jsonb_build_object('שם',concat_ws(' ', s.first_name,s.last_name),
    'טלפון',s.phone,
    'דואר אלקטרוני',s.email,
    'אזור ותחומי עניין',concat_ws(' ', s.region,s.regions,s.interests,s.categories,s.subcategories,s.looking_for),
    'תקציב',concat_ws(' ', s.budget_min,s.budget_max),
    'מקור וסטטוס',concat_ws(' ', s.source,s.manual_source,s.status),
    'הערות',concat_ws(' ', s.notes,s.manager_notes)) fields
   from public.business_alert_subscribers s where not coalesce(s.is_test,false)
 ), found as (
   select r.*,public.bsd_search_v2_evidence(r.fields,p_q) e from records r where public.bsd_search_v2_match(r.fields,p_q)
 )
 select 'subscriber'::text,r.id,r.ttl,r.sub,'לקוח VIP'::text,r.e->>'fields',r.arch,'site-buyers.html?open='||r.id::text,
  (case when public.crm_search_norm(r.ttl)=public.crm_search_norm(p_q) then 125
     when public.bsd_search_v2_match(jsonb_build_object('שם',r.ttl),p_q) then 100 else 45 end)-(case when r.arch then 5 else 0 end),r.upd
 from found r order by 9 desc,10 desc nulls last,r.id limit greatest(1,coalesce(p_limit,15));
end $$;
revoke all on function public.bsd_search_v2_subscribers(text,integer) from public,anon;
grant execute on function public.bsd_search_v2_subscribers(text,integer) to authenticated,service_role;

create or replace function public.bsd_unified_search_v2(p_q text,p_limit integer default 40,p_offset integer default 0)
returns table(kind text,id uuid,title text,subtitle text,badge text,extra_badge text,is_archived boolean,href text,rank integer,updated_at timestamptz,location text,linked jsonb,fuzzy boolean,matched_in text,presence jsonb,division text,total_count bigint,matched_excerpt text)
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null or not exists(select 1 from public.profiles f where f.id=auth.uid() and f.status='active') then raise exception 'forbidden' using errcode='42501'; end if;
 if nullif(btrim(coalesce(p_q,'')),'') is null then return; end if;
 return query

with
params as (select left(btrim(coalesce(p_q,'')),120) q, greatest(1,least(coalesce(p_limit,40),100)) lim,greatest(0,coalesce(p_offset,0)) off),
ls as materialized (select l.* from public.leads l where not coalesce(l.is_test,false)),
bs as materialized (select b.* from public.businesses b where not coalesce(b.is_test,false)),
brs as materialized (select * from public.brokers),
ms as materialized (select m.* from public.matches m where exists(select 1 from bs b where b.id=m.business_id) or exists(select 1 from ls l where l.id=m.buyer_id) or exists(select 1 from brs b where b.id=m.broker_id)),
ns as materialized (select n.table_name,n.record_id,string_agg(n.note_text,E'\n' order by n.created_at desc,n.id) body from public.record_notes n
  where (n.table_name='leads' and exists(select 1 from ls x where x.id=n.record_id))
     or (n.table_name='businesses' and exists(select 1 from bs x where x.id=n.record_id))
     or (n.table_name='brokers' and exists(select 1 from brs x where x.id=n.record_id))
     or (n.table_name='matches' and exists(select 1 from ms x where x.id=n.record_id))
  group by 1,2),
calls as materialized (select x.lead_id,string_agg(concat_ws(' ',p.ai_gist,p.ai_body,p.transcript),E'\n' order by p.started_at desc,p.id) body
  from public.phone_calls p cross join lateral (select p.lead_id union select unnest(p.existing_lead_ids)) x
  where not coalesce(p.is_test,false) and not coalesce(p.is_hidden,false)
    and exists(select 1 from ls l where l.id=x.lead_id)
  group by x.lead_id),
meet as materialized (select m.*,concat_ws(' ',m.title,m.meeting_date,m.location,m.summary_text,m.decisions,m.notes,m.next_action,m.open_questions,m.raw_transcript) meeting_text from public.match_meetings m where m.deleted_at is null),
lm as (select mt.buyer_id,string_agg(mt.meeting_text,E'\n' order by mt.meeting_date desc,mt.id) body from meet mt where mt.buyer_id is not null group by mt.buyer_id),
bm as (select mt.business_id,string_agg(mt.meeting_text,E'\n' order by mt.meeting_date desc,mt.id) body from meet mt where mt.business_id is not null group by mt.business_id),
mm as (select mt.match_id,string_agg(mt.meeting_text,E'\n' order by mt.meeting_date desc,mt.id) body from meet mt where mt.match_id is not null group by mt.match_id),
ma as (select ml.match_id,string_agg(concat_ws(' ',ml.description,ml.note,ml.buyer_response,ml.action_type),E'\n' order by ml.occurred_at desc,ml.id) body
  from public.match_activity_log ml where ml.deleted_at is null group by ml.match_id),
files as (select x.business_id,string_agg(x.name,' · ') body from (
 select business_id,concat_ws(' ',display_name,original_filename,category) name from public.business_file_meta
 union all select business_id,concat_ws(' ',file_name,document_type,category) from public.business_sale_files where deleted_at is null and status='active'
 ) x group by x.business_id),
estate_records as materialized (select r.* from public.estate_records r where public.estate_access() in ('admin','edit','read')),
er as (select rr.asset_id,string_agg(concat_ws(' ',rr.title,rr.payload::text),' · ') body from estate_records rr where rr.kind in ('research','referral','evidence') and not rr.archived group by rr.asset_id),
docs(kind,id,title,subtitle,badge,extra_badge,is_archived,href,updated_at,location,division,fields) as materialized (
 select 'lead'::text,l.id,coalesce(nullif(btrim(l.full_name),''),nullif(btrim(concat_ws(' ',l.first_name,l.last_name)),''),'ללא שם'),
 concat_ws(' · ',nullif(l.client_number,''),nullif(l.phone,''),nullif(l.city,''),l.status),
 case when l.type::text='seller' then 'בעל עסק' when l.type::text='partner' or l.buyer_type ilike '%משקיע%' then 'משקיע' else 'קונה' end,
 null::text,coalesce(l.is_archived,false),null::text,coalesce(l.updated_at,l.created_at),null::text,'crm'::text,jsonb_build_object('שם',concat_ws(' ', l.full_name,l.first_name,l.last_name),
    'טלפון',l.phone,
    'טלפון נוסף',l.phone2,
    'איש קשר נוסף',l.contact2_name,
    'טלפון איש קשר',l.contact2_phone,
    'דואר אלקטרוני',concat_ws(' ', l.email,l.contact2_email),
    'עיר וכתובת',concat_ws(' ', l.city,l.address,l.business_city,l.business_address),
    'מספר כרטיס',concat_ws(' ', l.client_number,l.internal_code),
    'מספר זיהוי',l.id_number,
    'שם העסק והחברה',concat_ws(' ', l.business_name,l.lead_business_label,l.company,l.job_title),
    'תחום ודרישות',concat_ws(' ', l.requested_field,l.requested_categories,l.requested_area,l.buyer_type,l.business_field,l.current_business_info,l.intake_customer_wants),
    'תקציב ומחירים',concat_ws(' ', l.budget,l.equity,l.asking_price,l.requested_revenue,l.requested_profit,l.financing_capacity),
    'מקור וסטטוס',concat_ws(' ', l.source,l.original_source,l.status,l.handling_status,l.agreement_status,l.lead_call_status,l.origin_entered_by_name,l.referred_by_agent_name),
    'מספר הסכם',l.agreement_number,
    'הערות',l.notes,
    'מהות השיחה',concat_ws(' ', l.intake_conversation_summary,l.intake_important_details),
    'חקר מקדים',concat_ws(' ', l.pre_research,l.intake_conversation_notes),
    'סיכום פגישה',l.meeting_summary,
    'יומן הערות',n.body,
    'שיחות מתועדות',c.body,
    'פגישות מתועדות',lm.body)
 from ls l left join ns n on n.table_name='leads' and n.record_id=l.id left join calls c on c.lead_id=l.id left join lm on lm.buyer_id=l.id
 union all
 select 'business',b.id,coalesce(nullif(b.internal_name,''),nullif(b.anon_display_name,''),'עסק'),concat_ws(' · ',b.business_number,b.owner_name,b.owner_phone,b.city),'עסק',
 null,coalesce(b.is_archived,false),'businesses.html?open='||b.id::text,coalesce(b.updated_at,b.created_at),null,'crm',jsonb_build_object('שם העסק',concat_ws(' ', b.internal_name,b.anon_display_name,b.anonymous_name,b.legal_name),
    'שם בעל העסק',concat_ws(' ', b.owner_name,sl.full_name),
    'איש קשר נוסף',b.contact2_name,
    'טלפון בעל העסק',b.owner_phone,
    'טלפון איש קשר',b.contact2_phone,
    'טלפון ליד מקושר',sl.phone,
    'טלפון נוסף ליד מקושר',sl.phone2,
    'דואר אלקטרוני',concat_ws(' ', b.owner_email,b.contact2_email,sl.email),
    'מספר עסק',concat_ws(' ', b.business_number,b.internal_code),
    'מספר זיהוי',b.id_number,
    'כתובת',concat_ws(' ', b.city,b.region,b.address,b.signer_city,b.signer_address),
    'תחום',concat_ws(' ', b.field,b.category,b.subcategory,b.website),
    'מחיר ונתונים כספיים',concat_ws(' ', b.asking_price,b.annual_revenue,b.operating_profit,b.net_profit),
    'מספר עובדים וותק',concat_ws(' ', b.employees_count,b.years_active),
    'מקור וסטטוס',concat_ws(' ', b.source,b.original_source,b.status,b.listing_status,b.agreement_status,b.origin_entered_by_name,b.referred_by_agent_name),
    'מספר הסכם',b.agreement_number,
    'תיאור',concat_ws(' ', b.short_description,b.sale_reason,b.sold_to,b.internal_business_summary,b.anon_summary),
    'הערות',b.notes,
    'חקר',concat_ws(' ', b.pre_research,b.market_research_brief,b.market_reviews),
    'יומן הערות',n.body,
    'פגישות מתועדות',bm.body,
    'שמות קבצים',files.body,
    'שיחות ליד מקושר',c.body)
 from bs b left join ls sl on sl.id=b.seller_id left join ns n on n.table_name='businesses' and n.record_id=b.id left join bm on bm.business_id=b.id left join files on files.business_id=b.id left join calls c on c.lead_id=b.seller_id
 union all
 select 'broker',b.id,coalesce(nullif(b.full_name,''),'מתווך'),concat_ws(' · ',b.reference_code,b.phone,b.city),'מתווך',null,coalesce(b.is_archived,false),
 'brokers.html?open='||b.id::text,coalesce(b.updated_at,b.created_at),'מתווכים · '||case when coalesce(b.is_archived,false) then 'ארכיון' else 'רשימת מתווכים' end,'crm',jsonb_build_object('שם',concat_ws(' ', b.full_name,b.first_name,b.last_name),
    'טלפון',b.phone,
    'דואר אלקטרוני',b.email,
    'משרד וכתובת',concat_ws(' ', b.office_name,b.city,b.address),
    'קוד מתווך',b.reference_code,
    'מספר הסכם',b.agreement_number,
    'הערות',concat_ws(' ', b.notes,b.short_note,b.looking_for,b.status,b.agreement_status),
    'יומן הערות',n.body)
 from brs b left join ns n on n.table_name='brokers' and n.record_id=b.id
 union all
 select 'review',y.id,coalesce(nullif(y.full_name,''),'ליד ללא שם'),concat_ws(' · ',y.phone,y.email,y.classification),'לידים 2026',
 case when y.is_hidden then 'הוסר מהרשימה' when y.transferred_to_id is not null then 'הועבר לכרטיס' end,false,
 'leads-hub.html?open='||y.id::text||'&tab=y2026',coalesce(y.received_at,y.created_at),'לידים · לידים 2026','crm',jsonb_build_object('שם',y.full_name,
    'טלפון',y.phone,
    'דואר אלקטרוני',y.email,
    'מקור וסיווג',concat_ws(' ', y.source,y.raw_purpose,y.classification,y.review_status),
    'תוכן הפנייה',y.message_content,
    'תאריך פנייה',y.received_at::date)
 from public.leads_2026_review y
 union all
 select 'training',t.id,coalesce(nullif(btrim(concat_ws(' ',t.first_name,t.last_name)),''),'ללא שם'),concat_ws(' · ',t.registration_number,t.phone,t.status),'מתעניין בהכשרה',null,coalesce(t.is_archived,false),
 'training-admin.html?open='||t.id::text,coalesce(t.updated_at,t.created_at),'הכשרות ומתעניינים','crm',jsonb_build_object('שם',concat_ws(' ', t.first_name,t.last_name,t.signed_name),
    'טלפון',t.phone,
    'דואר אלקטרוני',t.email,
    'כתובת',t.address,
    'מספר רישום',t.registration_number,
    'מספר זיהוי',t.id_number,
    'מחיר',concat_ws(' ', t.price_before_vat,t.price_with_vat),
    'מצב ותשלום',concat_ws(' ', t.status,t.payment_status,t.source),
    'הערות ופנייה',concat_ws(' ', t.admin_notes,t.original_inquiry))
 from public.training_leads t
 union all
 select 'task',t.id,coalesce(nullif(t.title,''),'משימה'),concat_ws(' · ',t.due_date,t.status,l.full_name,b.internal_name,br.full_name),'משימה / תזכורת',null,false,
 'tasks.html?open='||t.id::text,coalesce(t.updated_at,t.created_at),'משימות ותזכורות','crm',jsonb_build_object('שם משימה',t.title,
    'תיאור והערות',concat_ws(' ', t.description,t.completion_note),
    'מועד וסטטוס',concat_ws(' ', t.due_date,t.due_time,t.status,t.priority),
    'לקוח או עסק מקושר',concat_ws(' ', l.full_name,b.internal_name,br.full_name))
 from public.tasks t left join ls l on l.id=coalesce(t.buyer_id,case when t.related_type in ('lead','buyer') then t.related_id end)
 left join bs b on b.id=coalesce(t.business_id,case when t.related_type='business' then t.related_id end)
 left join brs br on br.id=case when t.related_type='broker' then t.related_id end
 union all
 select 'match',m.id,coalesce(nullif(concat_ws(' · ',coalesce(l.full_name,br.full_name),b.internal_name),''),'התאמה'),concat_ws(' · ',m.internal_code,m.status),'התאמה',null,false,
 'match-detail.html?id='||m.id::text,coalesce(m.updated_at,m.created_at),'מרכז ההתאמות','crm',jsonb_build_object('שם קונה או מתווך',concat_ws(' ', l.full_name,br.full_name),
    'שם עסק',b.internal_name,
    'מספר עסק',b.business_number,
    'קוד התאמה',m.internal_code,
    'סטטוס והתאמה',concat_ws(' ', m.status,m.match_percent,m.match_reason,m.match_source),
    'הערות ותגובות',concat_ws(' ', m.notes,m.buyer_response,m.final_result,m.stopped_reason),
    'פעולה ופגישה',concat_ws(' ', m.last_action,m.next_action,m.meeting_summary,m.meeting_date,m.next_action_at::date),
    'יומן הערות',n.body,
    'יומן פעילות',ma.body,
    'יומן פגישות',mm.body)
 from ms m left join ls l on l.id=m.buyer_id left join bs b on b.id=m.business_id left join brs br on br.id=m.broker_id
 left join ns n on n.table_name='matches' and n.record_id=m.id left join ma on ma.match_id=m.id left join mm on mm.match_id=m.id
 union all
 select 'estate_'||r.kind,r.id,concat_ws(' · ',r.reference_code,r.title),concat_ws(' · ',r.payload->>'city',r.payload->>'phone',r.payload->>'status'),
 case r.kind when 'asset' then 'נכס נדל״ן' when 'investor' then 'רוכש / משקיע נדל״ן' when 'report' then 'דוח נכס' when 'evidence' then 'מקור / בדיקה' when 'task' then 'משימה' else 'רשומת נדל״ן' end,
 null,r.archived,'real-estate.html?record='||r.id::text,r.updated_at,'BSD נדל״ן · '||case r.kind when 'asset' then 'כרטיס נכס' when 'investor' then 'כרטיס רוכש / משקיע' when 'report' then 'דוח נכס' else 'רשומה' end,'estate',jsonb_build_object('שם נכס או רשומה',r.title,
    'קוד נכס',r.reference_code,
    'פרטי נכס',r.payload::text,
    'נכס מקושר',concat_ws(' ', p.title,p.reference_code),
    'חקר ומקורות',er.body,
    'מתווך מקושר',concat_ws(' ', br.full_name,br.reference_code),
    'טלפון',r.payload->>'phone')
 from estate_records r left join estate_records p on p.id=r.asset_id left join er on er.asset_id=r.id left join brs br on br.id::text=r.payload->>'agentId'
 where not r.archived and r.kind not in ('activity','agent','research','referral')
),
hit as materialized (
 select d.*,case when public.crm_search_norm(d.title)=public.crm_search_norm(p.q) then 125
 when public.bsd_search_v2_match(jsonb_build_object('שם',d.title),p.q) then 105
 when public.bsd_search_v2_match(jsonb_build_object('שם',coalesce(d.fields->>'שם בעל העסק',d.fields->>'שם קונה או מתווך','')),p.q) then 95
 when public.bsd_search_v2_match(jsonb_build_object('טלפון',coalesce(d.fields->>'טלפון',d.fields->>'טלפון בעל העסק',''),'טלפון נוסף',d.fields->>'טלפון נוסף','מספר כרטיס',coalesce(d.fields->>'מספר כרטיס',d.fields->>'מספר עסק',d.fields->>'קוד מתווך',d.fields->>'קוד נכס','')),p.q) then 85
 else 40 end - (case when d.is_archived then 5 else 0 end) rnk,false fuzzy
 from docs d cross join params p where public.bsd_search_v2_match(d.fields,p.q)
),
vip as materialized (
 select s.kind,s.id,s.title,s.subtitle,s.badge,s.extra_badge,s.is_archived,s.href,s.updated_at,
 'לקוחות VIP · נרשמים לעדכונים'||case when s.is_archived then ' · ארכיון' else '' end location,'crm'::text division,'{}'::jsonb fields,s.rank rnk,false fuzzy
 from params p cross join lateral public.bsd_search_v2_subscribers(p.q,2147483647) s
),
exact as materialized (select * from hit union all select * from vip),
allhits as (
 select * from exact
 union all
 select d.*,10 rnk,true fuzzy from docs d cross join params p
 where not exists(select 1 from exact) and length(public.crm_search_norm(p.q))>=3 and p.q ~ '[[:alpha:]]'
 and d.kind in ('lead','business','broker','review','training','estate_asset','estate_investor')
 and public.word_similarity(public.crm_search_norm(p.q),public.crm_search_norm(d.title))>=0.57
),
page as materialized (
 select a.*,count(*) over() total from allhits a
 order by a.fuzzy,a.rnk desc,a.updated_at desc nulls last,a.kind,a.id
 limit (select lim from params) offset (select off from params)
)
select z.kind,z.id,z.title,z.subtitle,z.badge,
 case when z.kind='subscriber' then null else z.extra_badge end,
 z.is_archived,coalesce(z.href,(public.crm_search_lead_place(l)->>'page')||'?open='||z.id::text) href,z.rnk,z.updated_at,
 coalesce(z.location,case when z.kind='lead' then public.crm_search_lead_card(l)||' · '||(public.crm_search_lead_place(l)->>'place') when z.kind='business' then 'כרטיס עסק · '||public.crm_search_biz_place(b) end),
 coalesce(rel.links,'[]'::jsonb),z.fuzzy,
 case when z.fuzzy then 'שם דומה' when z.kind='subscriber' then 'בשדה: '||coalesce(z.extra_badge,'פרטי VIP') else 'בשדה: '||(e.j->>'fields') end,
 case when z.kind in ('lead','business') then jsonb_build_object(
 'business',coalesce(rel.has_business,false),'buyer',coalesce(rel.has_buyer,false),'lead',coalesce(rel.has_lead,false)) end,
 z.division,z.total,case when z.fuzzy or z.kind='subscriber' then null else e.j->>'excerpt' end
from page z cross join params p
left join ls l on z.kind='lead' and l.id=z.id left join bs b on z.kind='business' and b.id=z.id
left join lateral (select public.bsd_search_v2_evidence(z.fields,p.q) j where not z.fuzzy and z.kind<>'subscriber') e on true
left join lateral (
 select jsonb_agg(jsonb_build_object('kind',x.k,'title',x.ttl,'href',x.href,'where',x.loc) order by x.k,x.id)
  filter(where not (x.k=z.kind and x.id=z.id)) links,
 bool_or(x.k='business' and not x.arch) has_business,
 bool_or(x.k='lead' and not x.arch and x.loc like '%רשימת הקונים%') has_buyer,
 bool_or(x.k='lead' and not x.arch and x.loc like '%מסך הלידים%') has_lead
 from (
  select 'lead'::text k,ll.id,coalesce(nullif(ll.full_name,''),'ליד') ttl,(public.crm_search_lead_place(ll)->>'page')||'?open='||ll.id::text href,
   public.crm_search_lead_card(ll)||' · '||(public.crm_search_lead_place(ll)->>'place') loc,coalesce(ll.is_archived,false) arch
   from ls ll where z.kind in ('lead','business') and (ll.id=z.id or ll.id=b.seller_id or ll.business_id=b.id)
  union all
  select 'business',bb.id,coalesce(nullif(bb.internal_name,''),'עסק'),'businesses.html?open='||bb.id::text,'כרטיס עסק · '||public.crm_search_biz_place(bb),coalesce(bb.is_archived,false)
   from bs bb where z.kind in ('lead','business') and (bb.id=z.id or bb.seller_id=l.id or bb.id=l.business_id or (b.seller_id is not null and bb.seller_id=b.seller_id))
 ) x
) rel on z.kind in ('lead','business')
order by z.fuzzy,z.rnk desc,z.updated_at desc nulls last,z.kind,z.id
;
end $$;
revoke all on function public.bsd_unified_search_v2(text,integer,integer) from public,anon;
grant execute on function public.bsd_unified_search_v2(text,integer,integer) to authenticated,service_role;
