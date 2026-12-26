-- Dedicated to recordings made from a business card. Existing meeting paths stay unchanged.
insert into storage.buckets(id,name,public,file_size_limit)
values ('business-meeting-audio','business-meeting-audio',false,24000000);

create table public.business_meeting_records (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 owner_id uuid not null,
 started_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 state text not null default 'recording' check (state in ('recording','processing','failed','ready')),
 ext text not null check(ext in ('mp4','webm','ogg')),
 parts int not null default 0 check(parts between 0 and 999),
 seconds int not null default 0,
 labels jsonb not null default '[]',
 manual jsonb not null default '[]',
 result jsonb,
 issue text,
 lease uuid,
 meeting_id uuid unique references public.match_meetings(id) on delete cascade
);
create index business_record_by_card on public.business_meeting_records(business_id, started_at desc);
create table public.business_meeting_segments (
 record_id uuid references public.business_meeting_records(id) on delete cascade,
 part int not null, words text not null, primary key(record_id,part)
);
alter table public.business_meeting_records enable row level security;
alter table public.business_meeting_segments enable row level security;
revoke all on public.business_meeting_records, public.business_meeting_segments from anon,authenticated,public;
grant all on public.business_meeting_records, public.business_meeting_segments to service_role;
grant select on public.business_meeting_records to authenticated;
create policy business_record_read on public.business_meeting_records for select to authenticated using (
 public.has_full_business_access(business_id,auth.uid()) and not public.is_viewer_only()
 and (meeting_id is null or exists(select 1 from public.match_meetings m where m.id=meeting_id and m.deleted_at is null and m.business_id=business_meeting_records.business_id))
);
create policy business_record_listen on storage.objects for select to authenticated using (
 bucket_id='business-meeting-audio' and exists(select 1 from public.business_meeting_records r
 where r.id=public.safe_uuid((storage.foldername(storage.objects.name))[1]))
);
create policy business_record_append on storage.objects for insert to authenticated with check (
 bucket_id='business-meeting-audio' and exists(select 1 from public.business_meeting_records r
 join public.profiles p on p.id=r.owner_id
 where r.owner_id=auth.uid() and p.can_record is not false and r.state='recording'
 and r.id=public.safe_uuid((storage.foldername(storage.objects.name))[1])
 and storage.objects.name ~ ('^'||r.id::text||'/[0-9]{3}[.]'||r.ext||'$'))
);

-- Only the current processing lease can publish. Both writes commit or roll back together.
create function public.finish_business_record(rid uuid, worker uuid, report jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare r public.business_meeting_records; mid uuid; words_all text; n int;
begin
 select * into strict r from public.business_meeting_records
 where id=rid and lease=worker and state='processing' for update;
 select count(*),string_agg(words,E'\n' order by part) into n,words_all
 from public.business_meeting_segments where record_id=rid and part between 0 and r.parts-1;
 if n<>r.parts or nullif(trim(words_all),'') is null or nullif(report->>'summary','') is null then
   raise exception 'incomplete meeting';
 end if;
 insert into public.match_meetings (business_id,meeting_type,meeting_date,title,summary_text,decisions,
 open_questions,requested_documents,next_action,raw_transcript,status,created_by)
 values (r.business_id,'פגישה',(r.started_at at time zone 'Asia/Jerusalem')::date,'סיכום פגישה מוקלטת',
 report->>'summary'||coalesce((select E'\n'||string_agg((x->>'label')||': '||(x->>'value'), E'\n')
 from jsonb_array_elements(report->'fields') as x),''),
 report->>'decisions',report->>'questions',report->>'documents',report->>'next',words_all,'טיוטה',r.owner_id)
 returning id into mid;
 update public.business_meeting_records set meeting_id=mid,state='ready',result=report,issue=null,
 updated_at=now(),lease=null where id=rid;
end $$;
revoke all on function public.finish_business_record(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_business_record(uuid,uuid,jsonb) to service_role;
