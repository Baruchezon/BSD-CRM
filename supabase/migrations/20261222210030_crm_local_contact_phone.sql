-- Store valid Israeli contact numbers in local dialable format; preserve unknown/foreign numbers.
create or replace function bsd_private.crm_local_contact_phone(raw text, country text default null)
returns text language plpgsql immutable security invoker set search_path='' as $$
declare d text;
begin
 if raw is null or btrim(raw)='' then return raw; end if;
 -- Do not strip letters, extensions, multiple numbers, or other ambiguous inputs.
 if btrim(raw) !~ '^[+0-9[:space:]().-]+$' then return raw; end if;
 d:=regexp_replace(raw,'[^0-9]','','g');
 if d ~ '^(00972|972)' then
   d:='0'||regexp_replace(d,'^(00972|972)0?','');
 elsif (country is not null and upper(country)<>'IL') or btrim(raw) like '+%' or d like '00%' then
   return raw;
 end if;
 if d ~ '^(0[23489][0-9]{7}|0[57][0-9]{8})$' then return d; end if;
 return raw;
end $$;
create or replace function bsd_private.crm_local_contact_phone_trigger()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_table_name='leads' then
   new.phone:=bsd_private.crm_local_contact_phone(new.phone,new.country_code);
   new.phone2:=bsd_private.crm_local_contact_phone(new.phone2,new.country_code);
 elsif tg_table_name='businesses' then
   new.owner_phone:=bsd_private.crm_local_contact_phone(new.owner_phone,new.country_code);
   new.contact2_phone:=bsd_private.crm_local_contact_phone(new.contact2_phone,new.country_code);
 elsif tg_table_name='brokers' then
   new.phone:=bsd_private.crm_local_contact_phone(new.phone,null);
 end if;
 return new;
end $$;
create trigger aaa_crm_local_contact_phone before insert or update of phone,phone2,country_code on public.leads for each row execute function bsd_private.crm_local_contact_phone_trigger();
create trigger aaa_crm_local_contact_phone before insert or update of owner_phone,contact2_phone,country_code on public.businesses for each row execute function bsd_private.crm_local_contact_phone_trigger();
create trigger aaa_crm_local_contact_phone before insert or update of phone on public.brokers for each row execute function bsd_private.crm_local_contact_phone_trigger();
update public.leads set phone=bsd_private.crm_local_contact_phone(phone,country_code),phone2=bsd_private.crm_local_contact_phone(phone2,country_code)
where phone is distinct from bsd_private.crm_local_contact_phone(phone,country_code) or phone2 is distinct from bsd_private.crm_local_contact_phone(phone2,country_code);
update public.businesses set owner_phone=bsd_private.crm_local_contact_phone(owner_phone,country_code),contact2_phone=bsd_private.crm_local_contact_phone(contact2_phone,country_code)
where owner_phone is distinct from bsd_private.crm_local_contact_phone(owner_phone,country_code) or contact2_phone is distinct from bsd_private.crm_local_contact_phone(contact2_phone,country_code);
update public.brokers set phone=bsd_private.crm_local_contact_phone(phone,null)
where phone is distinct from bsd_private.crm_local_contact_phone(phone,null);
