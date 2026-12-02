begin;
create or replace function business_card_private.price_text(input text,old_price numeric,new_price numeric)
returns text language plpgsql immutable set search_path='' as $$
declare old_form text; new_form text; result text:=input; escaped text;
begin
 if input is null or old_price is null or new_price is null or old_price=new_price then return input; end if;
 foreach old_form in array array[old_price::text,trim(to_char(old_price,'FM999,999,999,999,990')),trim(to_char(old_price,'FM999999999999990'))] loop
  escaped:=replace(replace(old_form,'.','\.'),',','[,]');
  new_form:=rtrim(rtrim(to_char(new_price,'FM999,999,999,999,990.999999'),'0'),'.');
  result:=regexp_replace(result,'((?:מחיר(?:[[:space:]]+מבוקש)?|דרישת[[:space:]]+מחיר|asking[[:space:]]+price)[[:space:]:=]*[₪]?[[:space:]]*)'||escaped||'([^0-9]|$)','\1'||new_form||'\2','gi');
 end loop;
 return result;
end $$;
create or replace function business_card_private.before_business_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.asking_price is distinct from new.asking_price then
  new.short_description:=business_card_private.price_text(new.short_description,old.asking_price,new.asking_price);
  new.anon_summary:=business_card_private.price_text(new.anon_summary,old.asking_price,new.asking_price);
  new.internal_business_summary:=business_card_private.price_text(new.internal_business_summary,old.asking_price,new.asking_price);
  new.public_listing_marketing_text:=business_card_private.price_text(new.public_listing_marketing_text,old.asking_price,new.asking_price);
 end if;
 return new;
end $$;
revoke all on function business_card_private.price_text(text,numeric,numeric) from public,anon,authenticated;
revoke all on function business_card_private.before_business_change() from public,anon,authenticated;
commit;
