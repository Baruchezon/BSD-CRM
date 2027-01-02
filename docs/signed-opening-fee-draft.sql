-- Proposed schema. Apply as a versioned migration after review, before deploying the Edge Function.
-- No automatic payment, customer messages, or historical backfill is enabled.
create table public.signed_opening_fee_drafts (
  record_table text not null check (record_table in ('businesses','leads')),
  record_id uuid not null,
  agreement_number text not null,
  status text not null check (status in ('calculated','no_charge','review_required')),
  reason text,
  source_code text unique,
  vat_rate integer not null default 18 check (vat_rate = 18),
  net_agorot bigint,
  vat_agorot bigint,
  amount_agorot bigint,
  created_at timestamptz not null default now(),
  primary key(record_table,record_id,agreement_number),
  check (
    (status = 'review_required' and reason is not null and source_code is null and net_agorot is null and vat_agorot is null and amount_agorot is null)
    or (status in ('calculated','no_charge') and source_code is not null and reason is null
      and net_agorot is not null and vat_agorot is not null and amount_agorot is not null
      and net_agorot between 0 and 20000000 and vat_agorot = (net_agorot*18+50)/100
      and amount_agorot = net_agorot + vat_agorot
      and ((status='calculated' and net_agorot > 0) or (status='no_charge' and net_agorot=0)))
  )
);
alter table public.signed_opening_fee_drafts enable row level security;
revoke all on public.signed_opening_fee_drafts from public, anon, authenticated;
grant select,insert on public.signed_opening_fee_drafts to service_role;
