-- Provider acknowledgement can arrive after the client has been closed.
-- Only match a request prepared for that buyer by the same user.
create function bsd_private.buyer_wa_ack() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.direction='outbound' and new.status in ('accepted','sent','delivered','read') and not new.is_test
   and new.ambiguous_match is not true and new.lead_id is not null and new.sent_by is not null then
   update public.bsd_buyer_followups f set decision='submitted'
    where f.id=new.client_request_id and f.owner_id=new.sent_by and f.buyer_id=new.lead_id
     and f.channel='077' and f.decision is null;
 end if;
 return new;
end $$;
revoke all on function bsd_private.buyer_wa_ack() from public,anon,authenticated;
create trigger buyer_wa_ack after insert or update of status on public.whatsapp_messages
 for each row when(new.client_request_id is not null and new.direction='outbound')
 execute function bsd_private.buyer_wa_ack();
