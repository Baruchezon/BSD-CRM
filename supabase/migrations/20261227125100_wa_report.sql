-- RLS of business_outreach and business_outreach_events applies to the caller.
-- Return one contact per match and only owner-safe facts, never the chat text.
create function public.bsd_wa_outreach_report(p_business_id uuid,p_from date,p_to date)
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
   and e.stage in ('פנינו','נשלח חומר') and e.note like 'פנייה יזומה ל%'
 )
 select c.mid,case when split_part(trim(c.contact_name),' ',1)~'^[a-zA-Zא-ת]{2,24}$' then split_part(trim(c.contact_name),' ',1) else 'קונה' end,
   c.occurred_on,c.total,c.note like 'פנייה יזומה ללקוח VIP%',
   case when c.stage='נשלח חומר' then 'summary' when c.note like '%פנינו שוב%' then 'followup' else 'contact' end,
   coalesce((select case when a.stage='לא מעוניין' then 'declined' when a.stage='נקבעה פגישה' then 'meeting'
     when a.stage='לא ענה' then 'no_answer' when a.stage='ממתינים לתשובה' then 'waiting' else 'replied' end
     from public.business_outreach_events a where a.outreach_id=c.oid_ and a.visible_to_owner=true
     and a.occurred_on between c.occurred_on and p_to and a.created_at>c.created_at and coalesce(a.note,'') not like 'פנייה יזומה ל%'
     order by a.occurred_on desc,a.created_at desc limit 1),'waiting')
 from contact c where rn=1 order by c.occurred_on desc,c.created_at desc
$$;
revoke all on function public.bsd_wa_outreach_report(uuid,date,date) from public,anon;
grant execute on function public.bsd_wa_outreach_report(uuid,date,date) to authenticated,service_role;
