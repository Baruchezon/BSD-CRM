-- Allow the existing admin-only outreach policy to store the new contact kind.
-- No change to row-level security, ownership, or update rights.
grant insert (contact_kind) on table public.bsd_buyer_followups to authenticated;
