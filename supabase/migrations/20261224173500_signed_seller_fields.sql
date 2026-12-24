-- Seller mailing address is private. Never put it in the location used by listings.
alter table public.businesses add column signer_address text, add column signer_city text;

create function business_card_private.seller_fields(b public.businesses,l public.leads)
returns public.businesses language plpgsql set search_path='' as $$
declare reg text:=regexp_replace(l.id_number,'[^0-9]','','g');
begin
 if l.type is distinct from 'seller' or l.agreement_signed is not true
   or l.agreement_status is distinct from 'יש הסכם חתום' or nullif(trim(l.agreement_pdf_path),'') is null
   or nullif(trim(l.agreement_number),'') is null or reg is null or length(reg)<>9
   or (nullif(trim(b.id_number),'') is not null and regexp_replace(b.id_number,'[^0-9]','','g')<>reg)
   or b.is_archived or b.is_test or b.agreement_pdf_path is not null
   or (b.seller_id is not null and b.seller_id<>l.id)
   or (b.id is distinct from l.id and (b.seller_id is distinct from l.id or
       (b.agreement_number is distinct from l.agreement_number and not (
         nullif(trim(b.agreement_number),'') is null and length(regexp_replace(coalesce(b.owner_phone,''),'[^0-9]','','g'))>=9
         and right(regexp_replace(b.owner_phone,'[^0-9]','','g'),9)=right(regexp_replace(coalesce(l.phone,''),'[^0-9]','','g'),9)
       ))))
   or (nullif(trim(b.agreement_number),'') is not null and b.agreement_number<>l.agreement_number)
 then return b; end if;
 b.agreement_status:='יש הסכם חתום';
 b.agreement_number:=l.agreement_number;
 if nullif(trim(b.id_number),'') is null then b.id_number:=reg; end if;
 if nullif(trim(b.entity_type),'') is null and l.entity_type in ('עוסק מורשה','ח.פ.') then b.entity_type:=l.entity_type; end if;
 if coalesce(trim(b.legal_name),'') in ('','ע.מ','ע.מ.','עוסק מורשה','ח.פ.','ח.פ') and nullif(trim(l.company),'') is not null then b.legal_name:=trim(l.company); end if;
 if nullif(trim(b.signer_address),'') is null then b.signer_address:=nullif(trim(l.address),''); end if;
 if nullif(trim(b.signer_city),'') is null then b.signer_city:=nullif(trim(l.city),''); end if;
 if nullif(trim(b.owner_name),'') is null then b.owner_name:=nullif(trim(l.full_name),''); end if;
 if nullif(trim(b.owner_email),'') is null then b.owner_email:=nullif(trim(l.email),''); end if;
 if nullif(trim(b.owner_phone),'') is null then b.owner_phone:=nullif(trim(l.phone),''); end if;
 if nullif(trim(b.address),'') is null then b.address:=nullif(trim(l.business_address),''); end if;
 if nullif(trim(b.city),'') is null then b.city:=nullif(trim(l.business_city),''); end if;
 return b;
end $$;

-- A completed digital signature can arrive before or after conversion.
create function business_card_private.transfer_seller(l public.leads) returns int
language plpgsql security definer set search_path='' as $$
declare b public.businesses; v public.businesses; n int:=0;
begin
 for b in select * from public.businesses where id=l.id or seller_id=l.id for update loop
   v:=business_card_private.seller_fields(b,l);
   if to_jsonb(v)=to_jsonb(b) then continue; end if;
   update public.businesses set
    legal_name=v.legal_name,id_number=v.id_number,entity_type=v.entity_type,
    signer_address=v.signer_address,signer_city=v.signer_city,
    owner_name=v.owner_name,owner_email=v.owner_email,owner_phone=v.owner_phone,
    address=v.address,city=v.city,agreement_status=v.agreement_status,agreement_number=v.agreement_number
   where id=b.id;
   insert into business_card_private.fill_history(business_id,origin,before_values,after_values)
   select b.id,'signed seller',jsonb_object_agg(k,to_jsonb(b)->k),jsonb_object_agg(k,to_jsonb(v)->k)
   from jsonb_object_keys(to_jsonb(b)) as t(k) where to_jsonb(b)->k is distinct from to_jsonb(v)->k;
   n:=n+1;
 end loop;
 return n;
end $$;
create table business_card_private.seller_signatures(
 lead_id uuid primary key references public.leads(id) on delete cascade,
 agreement_number text not null, signed_at timestamptz not null
);
revoke all on business_card_private.seller_signatures from public,anon,authenticated;
insert into business_card_private.seller_signatures
 select l.id,l.agreement_number,l.agreement_pdf_uploaded_at from public.leads l
 join public.signed_agreements a on a.table_name='leads' and a.lead_type='seller'
 and a.record_id=l.id and a.agreement_number=l.agreement_number and a.signed_at=l.agreement_pdf_uploaded_at
 where l.type='seller' and l.agreement_signed and a.signer_name=l.full_name;

create function business_card_private.signed_lead_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.type='seller' and new.agreement_signed and new.agreement_pdf_uploaded_at is not null
   and new.agreement_pdf_uploaded_at is distinct from old.agreement_pdf_uploaded_at
   and auth.role()='service_role' then
   if nullif(trim(new.agreement_number),'') is not null then
     insert into business_card_private.seller_signatures values(new.id,new.agreement_number,new.agreement_pdf_uploaded_at)
      on conflict (lead_id) do update set signed_at=excluded.signed_at, agreement_number=excluded.agreement_number;
   end if;
   perform business_card_private.transfer_seller(new);
 end if;
 return null;
end $$;
create trigger signed_lead_event after update of agreement_pdf_uploaded_at on public.leads
for each row execute function business_card_private.signed_lead_event();

create function business_card_private.signed_card_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare l public.leads;
begin
 if tg_op='UPDATE' and new.agreement_pdf_uploaded_at is distinct from old.agreement_pdf_uploaded_at
   and new.agreement_pdf_uploaded_at is not null and new.agreement_pdf_path is not null
   and new.agreement_status='יש הסכם חתום' and auth.role()='service_role' then
   new.signer_address:=new.address;
   new.signer_city:=new.city;
   new.address:=old.address;
   new.city:=old.city;
   return new;
 end if;
 if new.agreement_pdf_path is not null or new.is_archived or new.is_test then return new; end if;
 if tg_op='UPDATE' and new.seller_id is not distinct from old.seller_id and new.agreement_number is not distinct from old.agreement_number then return new; end if;
 select s.* into l from public.leads s join business_card_private.seller_signatures a
   on a.lead_id=s.id
   and a.agreement_number=s.agreement_number and a.signed_at=s.agreement_pdf_uploaded_at
 where s.id=coalesce(new.seller_id,new.id) and s.type='seller'
   and (auth.role()='service_role' or public.has_agreement_record_access('leads',s.id,auth.uid()));
 if found then
   if tg_op='INSERT' then
     if new.address=l.address then new.address:=l.business_address; end if;
     if new.city=l.city then new.city:=l.business_city; end if;
   end if;
   new:=business_card_private.seller_fields(new,l);
 end if;
 return new;
end $$;
create trigger zz_signed_card_event before insert or update of seller_id,agreement_number,agreement_pdf_uploaded_at
 on public.businesses for each row execute function business_card_private.signed_card_event();

revoke all on function business_card_private.seller_fields(public.businesses,public.leads),
 business_card_private.transfer_seller(public.leads),business_card_private.signed_card_event(),
 business_card_private.signed_lead_event() from public,anon,authenticated;

-- Match the actual signing event. A mirrored status alone is insufficient.
select business_card_private.transfer_seller(l)
 from public.leads l join public.signed_agreements a on a.record_id=l.id and a.table_name='leads'
 and a.lead_type='seller' and a.agreement_number=l.agreement_number and a.signed_at=l.agreement_pdf_uploaded_at
 where l.type='seller' and l.agreement_signed and a.signer_name=l.full_name;
