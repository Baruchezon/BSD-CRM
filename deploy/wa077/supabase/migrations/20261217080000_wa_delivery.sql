create table public.wa_delivery_links (
 request_id uuid primary key,
 token_hash text unique not null,
 actor_id uuid not null,
 record_table text not null check(record_table in ('businesses','leads','brokers')),
 record_id uuid not null,
 purpose text not null,
 files jsonb not null default '[]'::jsonb,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 requested_by_client boolean not null,
 message_id uuid
);
alter table public.wa_delivery_links enable row level security;
revoke all on public.wa_delivery_links from public,anon,authenticated;
grant select,insert,update,delete on public.wa_delivery_links to service_role;
create index wa_delivery_expiry on public.wa_delivery_links(expires_at);
