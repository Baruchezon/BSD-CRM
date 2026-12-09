-- Additive schema. Existing source fields, policies and grants are untouched.
create schema if not exists bsd_attribution;
revoke all on schema bsd_attribution from public, anon, authenticated;
create table bsd_attribution.events (
 id uuid primary key default gen_random_uuid(),
 record_table text not null check(record_table in ('leads','businesses')),
 record_id uuid not null,
 recorded_at timestamptz not null default now(),
 event_kind text not null,
 awareness_source text, awareness_other text,
 attribution jsonb not null default '{}', actor_id uuid,
 is_test boolean not null default false
);
alter table bsd_attribution.events enable row level security;
revoke all on all tables in schema bsd_attribution from public,anon,authenticated;
create index on bsd_attribution.events(record_table,record_id,recorded_at);

alter table public.leads add column awareness_source text,
 add column awareness_other text,
 add column traffic_attribution jsonb not null default '{}',
 add column is_test boolean not null default false;
alter table public.businesses add column awareness_source text,
 add column awareness_other text,
 add column traffic_attribution jsonb not null default '{}',
 add column is_test boolean not null default false;
alter table public.website_lead_submissions add column awareness_source text,
 add column awareness_other text,
 add column traffic_attribution jsonb not null default '{}';

-- One validation list is generated with the UI and the server normalizer.
alter table public.leads add constraint leads_awareness_valid check(awareness_source is null or awareness_source in ('facebook','instagram','google','chatgpt','gemini','claude','perplexity','grok','tiktok','youtube','linkedin','whatsapp','friend','business_owner','broker','returning','previous_activity','other','dont_remember')),
 add constraint leads_awareness_other_valid check(length(coalesce(awareness_other,''))<=200 and (awareness_other is null or awareness_source='other')),
 add constraint leads_attribution_object check(jsonb_typeof(traffic_attribution)='object' and octet_length(traffic_attribution::text)<=8000);
alter table public.businesses add constraint businesses_awareness_valid check(awareness_source is null or awareness_source in ('facebook','instagram','google','chatgpt','gemini','claude','perplexity','grok','tiktok','youtube','linkedin','whatsapp','friend','business_owner','broker','returning','previous_activity','other','dont_remember')),
 add constraint businesses_awareness_other_valid check(length(coalesce(awareness_other,''))<=200 and (awareness_other is null or awareness_source='other')),
 add constraint businesses_attribution_object check(jsonb_typeof(traffic_attribution)='object' and octet_length(traffic_attribution::text)<=8000);

-- Trigger is not callable over the Data API. RLS still authorizes the record write.
create function bsd_attribution.audit_record() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare r jsonb; old_r jsonb;
begin
 r:=case when TG_OP='DELETE' then to_jsonb(OLD) else to_jsonb(NEW) end;
 old_r:=case when TG_OP='INSERT' then '{}'::jsonb else to_jsonb(OLD) end;
 if TG_OP<>'UPDATE' or (r->'awareness_source',r->'awareness_other',r->'traffic_attribution') is distinct from
  (old_r->'awareness_source',old_r->'awareness_other',old_r->'traffic_attribution') then
  insert into bsd_attribution.events(record_table,record_id,event_kind,awareness_source,awareness_other,attribution,actor_id,is_test)
  values(TG_TABLE_NAME,(r->>'id')::uuid,lower(TG_OP),r->>'awareness_source',r->>'awareness_other',coalesce(r->'traffic_attribution','{}'),auth.uid(),coalesce((r->>'is_test')::boolean,false) or coalesce(r->>'source','')='is_test' or coalesce(r->>'full_name','')~*'is_test');
 end if;
 if TG_OP='DELETE' then return OLD; end if; return NEW;
end $$;
revoke all on function bsd_attribution.audit_record() from public,anon,authenticated;
create trigger exposure_audit after insert or update or delete on public.leads for each row execute function bsd_attribution.audit_record();
create trigger exposure_audit after insert or update or delete on public.businesses for each row execute function bsd_attribution.audit_record();

-- All ingestion paths use this service-only RPC. It fills gaps; repeat answers
-- are retained in the event log and never replace the customer's saved answer.
create function public.bsd_capture_exposure(p_lead_id uuid,p jsonb) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare src text:=nullif(p->>'awareness_source',''); other_text text; a jsonb:=coalesce(p->'attribution','{}'); t boolean;
begin
 if src is not null and src not in ('facebook','instagram','google','chatgpt','gemini','claude','perplexity','grok','tiktok','youtube','linkedin','whatsapp','friend','business_owner','broker','returning','previous_activity','other','dont_remember') then raise exception 'invalid awareness source' using errcode='22023'; end if;
 other_text:=case when src='other' then nullif(left(p->>'awareness_other',200),'') end;
 if jsonb_typeof(a)<>'object' or octet_length(a::text)>8000 then raise exception 'invalid attribution';end if;
 select is_test or source='is_test' or coalesce(full_name,'')~*'is_test' into t from public.leads where id=p_lead_id for update;
 if not found then raise exception 'lead not found';end if;
 update public.leads set awareness_source=coalesce(awareness_source,src),
  awareness_other=case when awareness_source is null then other_text else awareness_other end,
  traffic_attribution=case when traffic_attribution='{}' then a else traffic_attribution end
 where id=p_lead_id;
 insert into bsd_attribution.events(record_table,record_id,event_kind,awareness_source,awareness_other,attribution,is_test)
 values('leads',p_lead_id,'customer_submission',src,other_text,a,coalesce(t,false));
end $$;
revoke all on function public.bsd_capture_exposure(uuid,jsonb) from public,anon,authenticated;
grant usage on schema bsd_attribution to service_role;
grant insert on bsd_attribution.events to service_role;
grant execute on function public.bsd_capture_exposure(uuid,jsonb) to service_role;

-- Transfer covers every writer, including agreements and link-to-existing flows.
create function bsd_attribution.carry_to_business() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare l public.leads%rowtype;
begin
 if NEW.seller_id is not null then
  select * into l from public.leads where id=NEW.seller_id;
  NEW.awareness_source:=coalesce(NEW.awareness_source,l.awareness_source);
  if NEW.awareness_source='other' then NEW.awareness_other:=coalesce(NEW.awareness_other,l.awareness_other);end if;
  if NEW.traffic_attribution='{}' then NEW.traffic_attribution:=coalesce(l.traffic_attribution,'{}');end if;
  NEW.is_test:=NEW.is_test or coalesce(l.is_test,false);
 end if;
 return NEW;
end $$;
revoke all on function bsd_attribution.carry_to_business() from public,anon,authenticated;
create trigger exposure_carry before insert or update of seller_id on public.businesses for each row execute function bsd_attribution.carry_to_business();

-- Explicit merge helper: requires UPDATE access to BOTH records under current RLS.
-- Never deletes either record. Old answers remain in the immutable event history.
create function public.bsd_merge_lead_exposure(p_source uuid,p_target uuid) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare s public.leads%rowtype; t public.leads%rowtype;
begin
 if p_source=p_target then return;end if;
 -- Ordered locks prevent opposite merge requests from deadlocking.
 perform 1 from public.leads where id in (p_source,p_target) order by id for update;
 update public.leads set awareness_source=awareness_source where id=p_source returning * into s;
 if not found then raise exception 'source not editable';end if;
 update public.leads set awareness_source=coalesce(awareness_source,s.awareness_source),
 awareness_other=case when awareness_source is null then s.awareness_other else awareness_other end,
 traffic_attribution=case when traffic_attribution='{}' then s.traffic_attribution else traffic_attribution end
 where id=p_target returning * into t;
 if not found then raise exception 'target not editable';end if;
 -- Trigger retains both values even when the target already has an answer.
end $$;
revoke all on function public.bsd_merge_lead_exposure(uuid,uuid) from public,anon;
grant execute on function public.bsd_merge_lead_exposure(uuid,uuid) to authenticated,service_role;

-- Verified provider campaign IDs and the URL tags actually on their ads.
create table nexus_metrics.exposure_campaigns(
 campaign_id text primary key,utm_source text not null,utm_medium text not null,
 utm_campaign text unique not null,side text not null,started_on date not null,
 first_delivery_on date,verified_at timestamptz not null default now(),evidence text not null
);
alter table nexus_metrics.exposure_campaigns enable row level security;
revoke all on nexus_metrics.exposure_campaigns from public,anon,authenticated,finance_reader;
insert into nexus_metrics.exposure_campaigns(campaign_id,utm_source,utm_medium,utm_campaign,side,started_on,first_delivery_on,evidence) values
 ('52650029630220','meta','paid_social','bsd_buyers_dec2026','buyer','2026-12-03','2026-12-03','Supermetrics Meta campaign, creative URL tags, daily impressions and spend verified 2026-12-09; first delivery 2026-12-03'),
 ('52650061580620','meta','paid_social','bsd_sellers_dec2026','seller','2026-12-03','2026-12-03','Supermetrics Meta campaign, creative URL tags, daily impressions and spend verified 2026-12-09; first delivery 2026-12-03');

-- Internal view only. No identifiers or PII leave the aggregate report function.
-- Connected identity components cover phone, phone2, email and explicit business links.
create view nexus_metrics.exposure_facts with(security_invoker=true) as
with recursive eligible as (
 select l.*,case when lead_side in ('buyer','seller') then lead_side
   when website_inquiry_kind in ('question','unknown','other','training','mixed') then 'unknown'
   when type::text='seller' then 'seller' when type::text in ('buyer','partner') then 'buyer' else 'unknown' end as side
 from public.leads l
 where not is_test and coalesce(source,'')!~*'is_test' and coalesce(full_name,'')!~*'is_test'
 and coalesce(archive_reason,'')!~*'is_test' and coalesce(status,'') not in ('בדיקה','test')
), ids as (
 select id,'p:'||right(regexp_replace(phone,'\D','','g'),9) k from eligible where length(regexp_replace(phone,'\D','','g'))>=9
 union select id,'p:'||right(regexp_replace(phone2,'\D','','g'),9) from eligible where length(regexp_replace(phone2,'\D','','g'))>=9
 union select id,'e:'||lower(trim(email)) from eligible where nullif(trim(email),'') is not null
), edges as (
 select a.id a,b.id b from ids a join ids b on a.k=b.k
 union select id,id from eligible
), reach(a,b) as (
 select a,b from edges union select r.a,e.b from reach r join edges e on e.a=r.b
), canonical as (
 select a,min(b::text)::uuid as cid from reach group by a
), observations as (
 select s.lead_id,s.created_at,s.traffic_attribution a,lower(regexp_replace(coalesce(s.utm,''),'\s*/\s*','/','g')) legacy
 from public.website_lead_submissions s where s.is_test is not true
 union all select id,created_at,traffic_attribution,'' from eligible
 union all select record_id,recorded_at,attribution,'' from bsd_attribution.events where record_table='leads' and not is_test
), paid as (
 select c.cid,min(r.campaign_id) campaign_id
 from observations o join canonical c on c.a=o.lead_id join nexus_metrics.exposure_campaigns r
 on ((lower(o.a->>'utm_source')=r.utm_source and lower(o.a->>'utm_medium')=r.utm_medium and lower(o.a->>'utm_campaign')=r.utm_campaign)
 or (split_part(o.legacy,'/',1)=r.utm_source and split_part(o.legacy,'/',2)=r.utm_medium and split_part(o.legacy,'/',3)=r.utm_campaign))
 and (o.created_at at time zone 'Asia/Jerusalem')::date>=r.started_on
 group by c.cid having count(distinct r.campaign_id)=1
)
select c.cid,min(l.created_at) as created_at,
 (array_agg(l.source order by l.created_at,l.id))[1] as source,
 (array_agg(l.side order by (l.side='unknown'),l.created_at,l.id))[1] as side,
 (array_agg(l.awareness_source order by (l.awareness_source is null),l.updated_at desc,l.id))[1] as awareness_source,
 max(p.campaign_id) as campaign_id,count(*)::integer as record_count
from eligible l join canonical c on c.a=l.id left join paid p on p.cid=c.cid group by c.cid;
revoke all on nexus_metrics.exposure_facts from public,anon,authenticated,finance_reader;

create function nexus_metrics.exposure_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare today date:=(now() at time zone 'Asia/Jerusalem')::date;
 launch date; n integer; previous_count integer; after_count integer; result jsonb;
begin
 if p_from is null or p_to is null or p_to<p_from or p_to>today or p_to-p_from>730 then raise exception 'invalid range' using errcode='22023';end if;
 select min(first_delivery_on) into launch from nexus_metrics.exposure_campaigns;
 n:=case when launch is null then 0 else greatest(0,least(today-launch,28)) end;
 select count(*) into previous_count from nexus_metrics.exposure_facts where n>0 and created_at>=(launch-n)::timestamp at time zone 'Asia/Jerusalem' and created_at<launch::timestamp at time zone 'Asia/Jerusalem';
 select count(*) into after_count from nexus_metrics.exposure_facts where n>0 and created_at>=launch::timestamp at time zone 'Asia/Jerusalem' and created_at<(launch+n)::timestamp at time zone 'Asia/Jerusalem';
 with facts as materialized (select *, (created_at at time zone 'Asia/Jerusalem')::date as day from nexus_metrics.exposure_facts), period as (select * from facts where day between p_from and p_to)
 select jsonb_build_object(
 'ok',true,'from',p_from,'to',p_to,'timezone','Asia/Jerusalem','as_of',now(),
 'today',(select count(*) from facts where day=today),'yesterday',(select count(*) from facts where day=today-1),
 'last_7_days',(select count(*) from facts where day between today-6 and today),
 'current_month',(select count(*) from facts where day between date_trunc('month',today)::date and today),
 'weekly_average',(select round(count(*)::numeric/4,2) from facts where day>=today-28 and day<today),
 'monthly_average',(select round(count(*)::numeric/3,2) from facts where day>= (date_trunc('month',today)-interval '3 months')::date and day<date_trunc('month',today)::date),
 'period_total',(select count(*) from period),
 'phone_leads',(select count(*) from period where coalesce(source,'')~*'טלפון|טלפונית|phone|call'),
 'documented_incoming_calls',(select count(*) from public.phone_calls where is_test is not true and not is_hidden and direction='incoming' and started_at>=p_from::timestamp at time zone 'Asia/Jerusalem' and started_at<(p_to+1)::timestamp at time zone 'Asia/Jerusalem'),
 'unknown_exposure',(select count(*) from period where awareness_source is null or awareness_source='dont_remember'),
 'attributed',(select count(*) from period where campaign_id is not null),
 'unattributed',(select count(*) from period where campaign_id is null),
 'deduplicated_records',(select coalesce(sum(record_count-1),0) from period),
 'sides',(select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select side,count(*) as leads from period group by side order by leads desc,side)z),
 'sources',(select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select coalesce(nullif(trim(source),''),'לא ידוע') as source,count(*) as leads from period group by 1 order by leads desc,source)z),
 'exposure',(select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select coalesce(awareness_source,'unknown') as source,count(*) as leads from period group by 1 order by leads desc,source)z),
 'daily',(select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select d::date as day,count(p.cid) as leads from generate_series(p_from::timestamp,p_to::timestamp,'1 day') d left join period p on p.day=d::date group by 1 order by day)z),
 'campaigns',(select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select r.campaign_id,r.utm_campaign,r.side,r.started_on,r.first_delivery_on,count(p.cid) as leads from nexus_metrics.exposure_campaigns r left join period p on p.campaign_id=r.campaign_id group by r.campaign_id order by r.campaign_id)z),
 'comparison',jsonb_build_object('launch',launch,'days',n,'before_from',launch-n,'before_to',launch-1,'after_from',launch,'after_to',launch+n-1,'before',case when n>0 then previous_count end,'after',case when n>0 then after_count end,'percent_change',case when n>0 and previous_count>0 then round(100.0*(after_count-previous_count)/previous_count,1) end),
 'definitions',jsonb_build_object('weekly_average','28 ימים מלאים קודמים חלקי 4','monthly_average','3 חודשים קלנדריים מלאים קודמים חלקי 3','identity','איחוד מספר טלפון, טלפון נוסף או אימייל זהים; מועד הכרטיס הראשון נשמר','attribution','תגי UTM התואמים למודעות שנבדקו; דיווח לקוח לבדו אינו שיוך לקמפיין','comparison','תקופות שוות של ימים מלאים; היום החלקי אינו נכלל בהשוואה'))
 into result;
 return result;
end $$;
revoke all on function nexus_metrics.exposure_report(date,date) from public,anon,authenticated;
grant execute on function nexus_metrics.exposure_report(date,date) to finance_reader;
comment on function nexus_metrics.exposure_report(date,date) is 'Aggregate only. No contact data or row identifiers. Same restricted finance_reader path as existing NEXUS reports.';
