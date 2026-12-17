create table public.signed_drive_receipts (
  file_key text primary key,
  drive_id text,
  verified_at timestamptz,
  retry_after timestamptz not null default now(),
  issue text
);
alter table public.signed_drive_receipts enable row level security;
revoke all on public.signed_drive_receipts from public,anon,authenticated;
grant select,insert,update on public.signed_drive_receipts to service_role;
create function public.claim_signed_drive_batch() returns table(file_key text, kind text, path text, title text, checksum text, bytes bigint)
language sql security definer set search_path='' as $$
with cards as (
 select 'businesses' kind,id,concat_ws(' ',nullif(owner_name,''),internal_name) label,agreement_pdf_path p,agreement_pdf_uploaded_at dt,agreement_status st from public.businesses
 union all select 'leads',id,full_name,agreement_pdf_path,agreement_pdf_uploaded_at,agreement_status from public.leads
 union all select 'brokers',id,full_name,agreement_pdf_path,agreement_pdf_uploaded_at,agreement_status from public.brokers
), versions as (
 select c.kind,c.id,coalesce(nullif(c.label,''),s.signer_name) label,s.storage_path p,s.signed_at dt from public.signed_agreements s join cards c on c.kind=s.table_name and c.id=s.record_id
 union all select kind,id,label,p,dt from cards where p is not null and st='יש הסכם חתום'
), objects as (
 select distinct on (o.id) md5(o.id::text||':'||o.version::text) k,v.kind,v.p,coalesce(nullif(v.label,''),'BSD')||' '||to_char(coalesce(v.dt,o.created_at) at time zone 'Asia/Jerusalem','DD.MM.YYYY')||'.pdf' title,trim(both '"' from o.metadata->>'eTag') checksum,(o.metadata->>'size')::bigint bytes
 from versions v join storage.objects o on o.bucket_id='business-files' and o.name=v.p
 where v.p like 'agreements/%' and position(v.id::text in v.p)>0 and v.p not like '%..%' and o.version is not null
 order by o.id,v.dt desc nulls last
), batch as (
 insert into public.signed_drive_receipts as r(file_key,retry_after)
 select k,now()+interval '10 minutes' from objects o left join public.signed_drive_receipts d on d.file_key=o.k
 where coalesce(d.retry_after,now())<=now() order by d.retry_after nulls first,k limit 10
 on conflict(file_key) do update set retry_after=excluded.retry_after where r.retry_after<=now() returning r.file_key
)
select o.* from objects o join batch b on b.file_key=o.k
$$;
revoke all on function public.claim_signed_drive_batch() from public,anon,authenticated;
grant execute on function public.claim_signed_drive_batch() to service_role;
