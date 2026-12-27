-- Normalize links emitted by the prior Connect360 client before its cache is refreshed.
-- Existing RLS remains unchanged. Only a verified anonymous-file link for the
-- same buyer and sending user, together with authorized business access, qualifies.
create function bsd_private.normalize_legacy_ai_anonymous_outreach() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.channel='054' and new.contact_kind='contact' and new.decision is null
   and cardinality(new.business_ids)=1
   and (auth.uid() is null or new.owner_id=auth.uid())
   and public.has_full_business_access(new.business_ids[1],new.owner_id)
   and exists (
     select 1 from public.whatsapp_short_links k
     where k.code=substring(new.body from 'https://bsd-sale-file-builder[.]onrender[.]com/a/([A-Za-z0-9]{16})(?:[^A-Za-z0-9]|$)')
       and k.record_table='leads' and k.record_id=new.buyer_id and k.created_by=new.owner_id
       and k.kind='file' and k.target_url like 'https://bsd-sale-file-builder.onrender.com/a/'||k.code||'#%'
       and k.revoked_at is null and k.expires_at>=new.created_at
   ) then
   new.contact_kind:='anonymous';
 end if;
 return new;
end $$;
revoke all on function bsd_private.normalize_legacy_ai_anonymous_outreach() from public,anon,authenticated;
create trigger normalize_legacy_ai_anonymous_outreach before insert on public.bsd_buyer_followups
 for each row when(new.channel='054' and new.contact_kind='contact') execute function bsd_private.normalize_legacy_ai_anonymous_outreach();
-- Repair only still-pending legacy handoffs with matching verified links.
update public.bsd_buyer_followups f set contact_kind='anonymous'
 where f.channel='054' and f.contact_kind='contact' and f.decision is null and cardinality(f.business_ids)=1
 and public.has_full_business_access(f.business_ids[1],f.owner_id)
 and exists(
   select 1 from public.whatsapp_short_links k
   where k.code=substring(f.body from 'https://bsd-sale-file-builder[.]onrender[.]com/a/([A-Za-z0-9]{16})(?:[^A-Za-z0-9]|$)')
     and k.record_table='leads' and k.record_id=f.buyer_id and k.created_by=f.owner_id
     and k.kind='file' and k.target_url like 'https://bsd-sale-file-builder.onrender.com/a/'||k.code||'#%'
     and k.revoked_at is null and k.expires_at>=f.created_at
 );