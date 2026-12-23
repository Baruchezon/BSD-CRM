-- Immutable referrals, communications and research versions under the existing estate RLS.
alter table public.estate_records drop constraint estate_records_kind_check;
alter table public.estate_records add constraint estate_records_kind_check check(kind in ('asset','agent','investor','evidence','scenario','report','task','activity','referral','research'));
create index estate_buyer_log on public.estate_records ((payload->>'investorId'),created_at desc) where kind='activity';
create index estate_referral_log on public.estate_records ((payload->>'agentId'),created_at desc) where kind='referral';
create function public.estate_catalog_check() returns trigger language plpgsql security invoker set search_path='' as $$
declare p jsonb := new.payload; n text;
begin
 if new.kind in ('research','referral','activity') and tg_op='UPDATE' then raise exception 'Append only';end if;
 if new.kind in ('research','referral') and new.asset_id is null then raise exception 'Parent required';end if;
 if new.kind='referral' and pg_trigger_depth()<2 then raise exception 'Generated referrals only';end if;
 if new.kind='activity' then
   if not exists(select 1 from public.estate_records where id=(p->>'investorId')::uuid and kind='investor' and not archived)
   or coalesce(p->>'event','') not in ('mail','call','wa','meeting','delivery')
   or nullif(p->>'date','') is null or (p->>'date')::date>(now() at time zone 'Asia/Jerusalem')::date
   or (p->>'event'='delivery' and (new.asset_id is null or coalesce(p->>'channel','') not in ('mail','wa','other') or p->>'confirmed' is distinct from 'true')) then raise exception 'Invalid activity'; end if;
 end if;
 if new.kind in ('asset','investor') then
  if nullif(trim(p->>'city'),'') is null or not coalesce(('{"homeType":["flat","garden","penthouse","duplex","villa","cottage","building","other"],"land":["plot","farm","reserve","tradeLot","other"],"renewal":["evacuation","strengthen","rebuild","other"],"retail":["hall","shop","office","offices","mall","showroom","clinic","hotel","restaurant","warehouse","other"],"industrial":["factory","workshop","warehouse","logistics","other"],"other":["mixed","parking","other"]}'::jsonb)->(p->>'type') ? (p->>'subtype'),false) and not (new.kind='investor' and coalesce(p->>'subtype','')='' and ('{"homeType":["flat","garden","penthouse","duplex","villa","cottage","building","other"],"land":["plot","farm","reserve","tradeLot","other"],"renewal":["evacuation","strengthen","rebuild","other"],"retail":["hall","shop","office","offices","mall","showroom","clinic","hotel","restaurant","warehouse","other"],"industrial":["factory","workshop","warehouse","logistics","other"],"other":["mixed","parking","other"]}'::jsonb) ? coalesce(p->>'type','')) then raise exception 'Invalid property class';end if;
  if not (('{"type":["homeType","land","renewal","retail","industrial","other"],"planStage":["unknown","noPlan","prepare","submitted","deposit","objections","approved","effective","rejected","na"],"permitStage":["unknown","prePermit","info","applied","conditions","design","fees","issued","rejected","expired","na"],"buildStage":["unknown","vacant","existing","demolition","buildingNow","complete","na"],"occupancy":["unknown","unoccupied","occupied","na"],"formStage":["unknown","awaiting","form4","authorised","finished","na"],"deal":["full","part","partner","combo","lease","longLease","option","rights","shares","swap","other","study"],"origin":["owner","agent","friend","client","developer","web","internal","other"],"buyerKind":["private","company"],"event":["call","mail","wa","meeting","delivery"],"channel":["mail","wa","other"],"direction":["incoming","outgoing"]}'::jsonb)->'deal' ? coalesce(p->>'deal','')) then raise exception 'Invalid deal';end if;
 end if;
 if new.kind='investor' and (coalesce(p->>'buyerKind','') not in ('private','company') or nullif(trim(p->>'areas'),'') is null or coalesce((p->>'budget')::numeric,0)<=0 or coalesce(nullif(p->>'minBudget','')::numeric,0)>(p->>'budget')::numeric or p->>'deal'='study') then raise exception 'Buyer requirements missing';end if;
 if new.kind='asset' then
   foreach n in array array['planStage','permitStage','buildStage','occupancy','formStage','origin'] loop
    if not (('{"type":["homeType","land","renewal","retail","industrial","other"],"planStage":["unknown","noPlan","prepare","submitted","deposit","objections","approved","effective","rejected","na"],"permitStage":["unknown","prePermit","info","applied","conditions","design","fees","issued","rejected","expired","na"],"buildStage":["unknown","vacant","existing","demolition","buildingNow","complete","na"],"occupancy":["unknown","unoccupied","occupied","na"],"formStage":["unknown","awaiting","form4","authorised","finished","na"],"deal":["full","part","partner","combo","lease","longLease","option","rights","shares","swap","other","study"],"origin":["owner","agent","friend","client","developer","web","internal","other"],"buyerKind":["private","company"],"event":["call","mail","wa","meeting","delivery"],"channel":["mail","wa","other"],"direction":["incoming","outgoing"]}'::jsonb)->n ? coalesce(p->>n,'')) then raise exception 'Missing status or source';end if;
   end loop;
   if p->>'origin'='agent' and not exists(select 1 from public.estate_records where id=(p->>'agentId')::uuid and kind='agent' and not archived) then raise exception 'Broker required';end if;
   if p->>'origin' not in ('agent','owner','internal') and nullif(trim(p->>'referrer'),'') is null then raise exception 'Referrer required';end if;
   if nullif(trim(p->>'ownerName'),'') is null and (p->>'origin'='owner' or p->>'unidentified' is distinct from 'true') then raise exception 'Owner details required';end if;
   if p->>'deal'<>'study' and nullif(trim(p->>'terms'),'') is null then raise exception 'Terms required';end if;
   if p->>'offered'='true' and (p->>'deal'='study' or coalesce(nullif(p->>(case when p->>'deal'='lease' then 'rent' else 'price' end),'')::numeric,0)<=0) then raise exception 'Price required';end if;
 end if;
 return new;
end $$;
revoke all on function public.estate_catalog_check() from public,anon,authenticated;
create trigger estate_validate before insert or update on public.estate_records for each row execute function public.estate_catalog_check();
create function public.estate_open_file() returns trigger language plpgsql security invoker set search_path='' as $$
declare previous jsonb:='{}'; p jsonb:=new.payload; keys text[]:=array['origin','agentId','referrer','refPhone','refDate'];
begin
 if tg_op='UPDATE' then previous:=old.payload;end if;
 if tg_op='INSERT' or exists (select 1 from unnest(keys) k where previous->>k is distinct from p->>k) then
 insert into public.estate_records(kind,asset_id,title,payload) values('referral',new.id,new.title,jsonb_build_object('origin',p->>'origin','agentId',p->>'agentId','referrer',p->>'referrer','refPhone',p->>'refPhone','refDate',p->>'refDate','ownerName',case when p->>'origin'='owner' then p->>'ownerName' end));
 end if;
 if tg_op='INSERT' or exists(select 1 from unnest(array['market','city','street','house','block','parcel']) k where previous->>k is distinct from p->>k) then
 insert into public.estate_records(kind,asset_id,title,payload) values('research',new.id,new.title,jsonb_build_object('state','queued','revision',new.rev,'entries','[]'::jsonb,'issues','[]'::jsonb,'intake',jsonb_build_object('block',p->>'block','parcel',p->>'parcel','planStage',p->>'planStage','permitStage',p->>'permitStage','usage',p->>'usage','capacity',p->>'capacity')));
 end if;
 return new;
end $$;
revoke all on function public.estate_open_file() from public,anon,authenticated;
create trigger estate_autofile after insert or update on public.estate_records for each row when (new.kind='asset') execute function public.estate_open_file();
