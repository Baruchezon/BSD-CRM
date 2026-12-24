-- Only the server may read or consume an activation ticket. No password or raw token is stored.
create table public.matrix_invitations (
 id uuid primary key default gen_random_uuid(),
 email text not null check (email=lower(btrim(email)) and length(email) between 5 and 254),
 full_name text not null check (length(btrim(full_name)) between 2 and 100),
 phone text not null default '' check (phone='' or phone ~ '^[+][1-9][0-9]{8,14}$'),
 level text not null check(level in ('read','edit')),
 invited_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '7 days',
 state text not null default 'pending' check(state in ('pending','processing','accepted','cancelled')),
 token_hash text check(length(token_hash)=64), valid_until timestamptz,
 last_email timestamptz, mail_count integer not null default 0,
 channel text check(channel in ('email','personal','office')),
 delivery text, last_delivery timestamptz,
 activated_at timestamptz, member uuid references public.profiles(id) on delete set null
);
create unique index matrix_pending_email on public.matrix_invitations(email) where state in ('pending','processing');
alter table public.matrix_invitations enable row level security;
revoke all on public.matrix_invitations from public,anon,authenticated;
grant select,insert,update on public.matrix_invitations to service_role;
create table public.matrix_member_events(
 id uuid primary key default gen_random_uuid(), at timestamptz not null default now(),
 actor uuid not null, event text not null, member uuid, invitation uuid, detail text
);
alter table public.matrix_member_events enable row level security;
revoke all on public.matrix_member_events from public,anon,authenticated;
grant select,insert on public.matrix_member_events to service_role;

create function public.matrix_set_access(actor_id uuid,member_id uuid,requested text,previous text)
returns text language plpgsql security invoker set search_path='' as $$
declare prior text;
begin
 if requested is null or requested not in ('none','read','edit') or member_id=actor_id or
 not exists(select 1 from public.profiles where id=actor_id and status='active' and role='admin' and not must_change_password)
 then raise exception 'denied'; end if;
 perform 1 from public.profiles where id=member_id and role<>'admin' and (status='active' or requested='none') for update;
 if not found then raise exception 'denied'; end if;
 select level into prior from public.estate_team where member=member_id;
 if coalesce(prior,'none') is distinct from previous then raise exception 'changed'; end if;
 if requested='none' then
   delete from public.estate_team where member=member_id;
 else
   insert into public.estate_team(member,level) values(member_id,requested)
    on conflict(member) do update set level=excluded.level;
 end if;
 insert into public.matrix_member_events(actor,event,member,detail) values(actor_id,'permission',member_id,previous||' to '||requested);
 return requested;
end $$;
revoke all on function public.matrix_set_access(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.matrix_set_access(uuid,uuid,text,text) to service_role;

-- Invoked after the Auth API creates a new verified account. Only a server-set
-- app metadata binding is valid. Existing credentials and system admins are untouched.
create function public.matrix_finish_invite(ticket uuid, new_member uuid)
returns text language plpgsql security definer set search_path='' as $$
declare invite public.matrix_invitations;
begin
 select * into invite from public.matrix_invitations where id=ticket and state='processing' and expires_at>now() for update;
 if not found or not exists(select 1 from public.profiles where id=invite.invited_by and status='active' and role='admin' and not must_change_password)
  or not exists(select 1 from auth.users where id=new_member and lower(email)=invite.email and email_confirmed_at is not null
     and raw_app_meta_data->>'matrix_invite'=ticket::text)
 then raise exception 'invalid invitation'; end if;
 update public.profiles set first_name=split_part(invite.full_name,' ',1),last_name=btrim(substr(invite.full_name,length(split_part(invite.full_name,' ',1))+1)),
    phone=nullif(invite.phone,''),role='agent',can_record=false,can_view_buyer_rating=false,can_edit_buyer_rating=false
 where id=new_member and lower(email)=invite.email and status='active' and role='user';
 if not found or not exists(select 1 from public.profiles where id=new_member and role='agent' and not can_record)
 then raise exception 'profile mismatch'; end if;
 insert into public.estate_team(member,level) values(new_member,invite.level);
 update public.matrix_invitations set state='accepted',token_hash=null,valid_until=null,member=new_member,activated_at=now() where id=ticket;
 insert into public.matrix_member_events(actor,event,member,invitation,detail) values(invite.invited_by,'activation',new_member,ticket,invite.level);
 return invite.level;
end $$;
revoke all on function public.matrix_finish_invite(uuid,uuid) from public,anon,authenticated;
grant execute on function public.matrix_finish_invite(uuid,uuid) to service_role;

-- The CRM's general notes policy permits all signed-in accounts. New basic
-- accounts from MATRIX have no need for CRM notes. Existing staff are unchanged.
create policy matrix_basic_no_crm_notes on public.record_notes
 as restrictive for all to authenticated
 using (not coalesce((select auth.jwt())->'app_metadata' ? 'matrix_invite',false))
 with check (not coalesce((select auth.jwt())->'app_metadata' ? 'matrix_invite',false));
