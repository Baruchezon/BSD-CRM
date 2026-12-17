create table public.signed_drive_history (
 record_table text not null check(record_table in ('businesses','leads','brokers')),
 record_id uuid not null,
 agreement_number text not null,
 drive_id text not null unique,
 md5 text not null,
 verified_at timestamptz not null default now(),
 primary key(record_table,record_id,agreement_number)
);
alter table public.signed_drive_history enable row level security;
revoke all on public.signed_drive_history from anon,authenticated,public;
grant select on public.signed_drive_history to service_role;
create function public.agreement_archive_status(p_table text default null,p_id uuid default null)
returns table (entity text,record_id uuid,label text,archived boolean,available boolean,drive_id text,last_check timestamptz,state text)
language sql stable security definer set search_path='' as $$
with cards as (
 select 'businesses' entity,id,internal_name label,is_archived a,agreement_pdf_path path,agreement_status st,agreement_number num,created_at dt from public.businesses
 union all select 'leads',id,full_name,is_archived,agreement_pdf_path,agreement_status,agreement_number,created_at from public.leads
 union all select 'brokers',id,full_name,is_archived,agreement_pdf_path,agreement_status,agreement_number,created_at from public.brokers
)
select c.entity,c.id,c.label,c.a,o.id is not null,
 case when o.id is not null and d.issue is null then d.drive_id when c.path is null then h.drive_id end,
 case when c.path is null then h.verified_at else d.verified_at end,
 case when c.path is null and h.drive_id is not null then 'history'
 when o.id is null then 'missing' when d.issue is not null then 'retry' when d.verified_at is null then 'pending' else 'verified' end
from cards c
left join storage.objects o on o.bucket_id='business-files' and o.name=c.path
left join public.signed_drive_receipts d on d.file_key=md5(o.id::text||':'||o.version::text)
left join public.signed_drive_history h on h.record_id=c.id and h.record_table=c.entity and h.agreement_number=c.num
where auth.uid() is not null and public.is_active_user() and public.is_admin_or_manager(auth.uid())
and c.st='יש הסכם חתום' and (p_table is null or c.entity=p_table) and (p_id is null or c.id=p_id)
order by c.a,c.dt desc
$$;
revoke all on function public.agreement_archive_status(text,uuid) from public,anon;
grant execute on function public.agreement_archive_status(text,uuid) to authenticated;
