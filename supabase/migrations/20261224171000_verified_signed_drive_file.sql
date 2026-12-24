-- Retain archive authorization. A promoted lead is eligible only for this exact agreement.
create or replace function public.verified_signed_drive_file(p_table text,p_id uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare file_id text;
begin
  if p_id is null or p_table not in ('businesses','leads','brokers') or p_table is null
    or not exists(select 1 from public.profiles where id=auth.uid() and status='active' and role in ('admin','manager'))
  then return null; end if;
  select drive_id into file_id from public.agreement_archive_status(p_table,p_id)
    where state in ('verified','history') and last_check is not null;
  if file_id is null and p_table='businesses' then
    select a.drive_id into file_id from public.businesses b
      join public.leads l on l.id=b.seller_id and l.agreement_number=b.agreement_number
      cross join lateral public.agreement_archive_status('leads',l.id) a
      where b.id=p_id and nullif(trim(b.agreement_number),'') is not null
        and b.agreement_status='יש הסכם חתום' and b.agreement_pdf_path is null
        and a.state in ('verified','history') and a.last_check is not null;
  end if;
  return file_id;
end $$;
revoke all on function public.verified_signed_drive_file(text,uuid) from public,anon;
grant execute on function public.verified_signed_drive_file(text,uuid) to authenticated;
