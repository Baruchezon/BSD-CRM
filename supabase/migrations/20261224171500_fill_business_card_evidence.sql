-- Only server-side sources may supply evidence. Never write publication or price fields.
create table business_card_private.fill_history(
  id bigint generated always as identity primary key, business_id uuid not null,
  at_time timestamptz not null default now(), origin text not null,
  before_values jsonb not null, after_values jsonb not null
);
revoke all on business_card_private.fill_history from public,anon,authenticated;

-- Preserve the existing public projection when a private report first supplies turnover.
do $$
declare v text; definition text;
begin
 foreach v in array array['public_business_listings','businesses_anonymous_card'] loop
   definition:=pg_get_viewdef(('public.'||v)::regclass);
   if strpos(definition,'    annual_revenue,')=0 then raise exception 'Unexpected revenue column in %',v; end if;
   execute format('create or replace view public.%I as %s',v,
     replace(definition,'    annual_revenue,',
       '    case when financials_avg_meta #>> ''{annual_revenue,source_file_id}'' like ''internal-auto:%'' then null else annual_revenue end as annual_revenue,'));
 end loop;
end $$;

create function business_card_private.fill_gaps(bid uuid, origin text, evidence jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 b public.businesses%rowtype; prior jsonb; delta jsonb:='{}'; intake jsonb; yrs jsonb;
 m jsonb; y jsonb; v jsonb; k text; col text; label text; newest jsonb; r jsonb; idx int;
 keys text[]:=array['annual_revenue','operating_profit','net_profit','brief_financial_years','financials_avg_meta','short_description','intake_details','field','city','years_active','employees_count','address'];
begin
 select * into b from public.businesses where id=bid and not is_archived and not is_test for update;
 if not found then return false; end if;
 select jsonb_object_agg(key,value) into prior from jsonb_each(to_jsonb(b)) where key=any(keys);
 intake:=coalesce(b.intake_details,'{}'); yrs:=coalesce(b.brief_financial_years,'[]'); m:=coalesce(b.financials_avg_meta,'{}');
 if jsonb_typeof(intake)<>'object' or jsonb_typeof(yrs)<>'array' or jsonb_typeof(m)<>'object' then return false; end if;
 for k,v in select * from jsonb_each(coalesce(evidence->'details','{}')) loop
   if k=any(array['area_sqm','rent','lease_remaining','inventory_desc','inventory_value','equipment','customers','suppliers','strengths','weaknesses','competitors','seasonality','key_employees','general_impressions','hours','municipal_tax'])
      and nullif(trim(intake->>k),'') is null and jsonb_typeof(v)='string' and length(trim(v#>>'{}')) between 1 and 1000 then
      intake:=intake||jsonb_build_object(k,v);
   end if;
 end loop;
 if intake<>coalesce(b.intake_details,'{}') then delta:=delta||jsonb_build_object('intake_details',intake); end if;
 foreach k in array array['short_description','field','city','address','employees_count','years_active'] loop
   if nullif(trim(prior->>k),'') is null and nullif(trim(evidence->>k),'') is not null then
     if k in ('employees_count','years_active') and (evidence->>k)!~'^[0-9]{1,5}$' then continue; end if;
     delta:=delta||jsonb_build_object(k,evidence->k);
   end if;
 end loop;
 if b.money_currency='ILS' and coalesce(b.notes,'') !~ '(הוסר המחזור|המחזור הוסר|אין לפרסם מחזור|לא לציין מחזור)' then
   for y in select * from jsonb_array_elements(coalesce(evidence->'years','[]')) loop
     if not coalesce((y->>'year')~'^[0-9]{4}$' and (y->>'year')::int between 1990 and extract(year from now())
       and y->>'period' in ('full','partial','unspecified') and length(trim(y->>'source'))>1,false) then continue; end if;
     r:=jsonb_build_object('year',y->'year','period',y->'period','source',y->'source');
     foreach k in array array['revenue','operating_profit','net_profit','gross_profit','pretax'] loop
        if jsonb_typeof(y->k)='number' and abs((y->>k)::numeric)<1e13 and (k<>'revenue' or (y->>k)::numeric>=0) then r:=r||jsonb_build_object(k,y->k); end if;
     end loop;
     if (r-array['year','period','source'])='{}'::jsonb then continue; end if;
     select ord::int-1 into idx from jsonb_array_elements(yrs) with ordinality t(item,ord)
       where item->>'year'=y->>'year' and coalesce(item->>'period','full')=y->>'period' limit 1;
     if idx is null then yrs:=yrs||jsonb_build_array(r);
     else
       -- Preserve entered cells, including zero, provenance and any nonstandard period notes.
       if yrs->idx->>'source' = r->>'source' then yrs:=jsonb_set(yrs,array[idx::text],r||jsonb_strip_nulls(yrs->idx)); end if;
     end if;
     if r->>'period'='full' and (r->>'year')::int<extract(year from now()) and (newest is null or r->>'year'>newest->>'year') then newest:=r; end if;
   end loop;
   if yrs<>coalesce(b.brief_financial_years,'[]') then delta:=delta||jsonb_build_object('brief_financial_years',yrs); end if;
   if newest is not null then
     foreach k in array array['revenue','operating_profit','net_profit'] loop
       col:=case when k='revenue' then 'annual_revenue' else k end;
       if prior->>col is not null or newest->>k is null or m ? col or exists(
         select 1 from jsonb_array_elements(yrs) t where coalesce(t->>'period','full')='full' and t->>'year'>=newest->>'year'
         and (t->>'year'>newest->>'year' or t->>k is distinct from newest->>k)) then continue; end if;
       label:=(newest->>'year')||' · '||(newest->>'source');
       delta:=delta||jsonb_build_object(col,newest->k);
       m:=m||jsonb_build_object(col,jsonb_build_object('label',label,'years',jsonb_build_array(newest->'year'),'source_file_id','internal-auto:'||origin,'filled_at',now()));
     end loop;
   end if;
   if m<>coalesce(b.financials_avg_meta,'{}') then delta:=delta||jsonb_build_object('financials_avg_meta',m); end if;
 end if;
 if delta='{}' then return false; end if;
 select * into b from jsonb_populate_record(b,delta);
 update public.businesses set annual_revenue=b.annual_revenue,operating_profit=b.operating_profit,net_profit=b.net_profit,
   financials_avg_meta=b.financials_avg_meta,brief_financial_years=b.brief_financial_years,intake_details=b.intake_details,
   short_description=b.short_description,field=b.field,city=b.city,address=b.address,years_active=b.years_active,employees_count=b.employees_count where id=bid;
 insert into business_card_private.fill_history(business_id,origin,before_values,after_values)
 values(bid,origin,(select jsonb_object_agg(key,value) from jsonb_each(prior) where delta ? key),delta);
 return true;
end $$;
revoke all on function business_card_private.fill_gaps(uuid,text,jsonb) from public,anon,authenticated;

create function business_card_private.report_evidence(v jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare eco jsonb:=v->'econData'; y jsonb; row_data jsonb; years jsonb:='[]'; k text; dest text; months int; src text;
begin
 if not coalesce(v->>'status'='done' and v->>'draft'='false' and v->>'testMode'='false'
    and v->>'publishable'='true' and v->>'driveFileId'<>'' and jsonb_typeof(eco->'sourceYears')='array',false) then return '{}'; end if;
 for y in select * from jsonb_array_elements(eco->'sourceYears') loop
   if coalesce(y->>'sourceStatus','') not in ('audited','provisional') or y->>'temporaryOrder'='true' or nullif(y->>'sourceLabel','') is null then continue; end if;
   months:=(y->>'partialMonths')::int;
   src:=case when months between 1 and 11 then months||' חודשים · ' else '' end||
     case when y->>'sourceStatus'='audited' then 'דוח מבוקר' else 'דוח זמני' end||' · '||left(y->>'sourceLabel',140);
   row_data:=jsonb_build_object('year',y->'year','source',src,'period',case when months between 1 and 11 then 'partial'
     when (y->>'year')::int<extract(year from now()) and (months is null or months=12) then 'full' else 'unspecified' end);
   foreach k in array array['revenue','operating','net','grossProfit','pretax'] loop
     if exists(select 1 from jsonb_array_elements(coalesce(eco->'conflicts','[]')) c where c->>'year'=y->>'year'
        and (c->>'field'=k or (k<>'revenue' and c->>'field' in ('profitIdentity','profit')))) then continue; end if;
     dest:=case k when 'operating' then 'operating_profit' when 'net' then 'net_profit' when 'grossProfit' then 'gross_profit' else k end;
     row_data:=row_data||jsonb_build_object(dest,y->'lines'->k);
   end loop;
   years:=years||jsonb_build_array(row_data);
 end loop;
 return jsonb_build_object('years',years,'employees_count',eco#>'{profile,employees}','years_active',eco#>'{profile,seniorityYears}');
end $$;
revoke all on function business_card_private.report_evidence(jsonb) from public,anon,authenticated;

create function business_card_private.on_report_ready() returns trigger
language plpgsql security definer set search_path='' as $$
declare v jsonb;
begin
 if tg_table_name='generator_jobs_v2' then
   if new.status is distinct from 'done' or new.business_id is null then return new; end if;
   if tg_op='UPDATE' and old.status='done' and new.results is not distinct from old.results then return new; end if;
   for v in select value from jsonb_each(new.results) where value->>'businessId'=new.business_id::text
     and value->>'status'='done' and value->>'testMode'='false' and value->>'draft'='false' loop
     if v ? 'econData' then
       perform business_card_private.fill_gaps(new.business_id,'report:'||new.id,business_card_private.report_evidence(v));
     end if;
     update public.business_card_briefs set stale=true where business_id=new.business_id and not stale;
   end loop;
 elsif tg_table_name='business_card_briefs' then
   if not new.stale and new.data ? 'card_evidence' and exists (select 1 from public.profiles p where p.id=new.generated_by and p.status='active' and p.role in ('admin','manager')) then
     perform business_card_private.fill_gaps(new.business_id,'brief:'||new.generated_at,new.data->'card_evidence');
   end if;
 end if;
 return new;
exception when others then
 -- A failure to enrich must not discard an otherwise successful report.
 raise warning 'Business card enrichment % failed for %: %',tg_table_name,new.business_id,sqlstate;
 return new;
end $$;
revoke all on function business_card_private.on_report_ready() from public,anon,authenticated;
create trigger auto_fill_report after insert or update of status,results on public.generator_jobs_v2
for each row execute function business_card_private.on_report_ready();
create trigger auto_fill_brief after insert or update of data on public.business_card_briefs
for each row execute function business_card_private.on_report_ready();
