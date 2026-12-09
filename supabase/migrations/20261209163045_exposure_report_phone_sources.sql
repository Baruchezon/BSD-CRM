create or replace function nexus_metrics.exposure_report(p_from date,p_to date) returns jsonb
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
 'phone_leads',(select count(*) from period where coalesce(source,'')~*'טלפון|טלפונית|שיחה|שיחת|phone|call'),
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
