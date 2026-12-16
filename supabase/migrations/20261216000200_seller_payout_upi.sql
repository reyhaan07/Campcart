-- Where CampCart sends a seller's share of UPI sales. Additive only.
-- Readable by the seller and admins only (existing "own seller profile or admin" policy); the API never
-- returns it on public store or product endpoints.
alter table public.seller_profiles add column if not exists payout_upi_id text
  check (payout_upi_id is null or char_length(payout_upi_id) <= 320);
comment on column public.seller_profiles.payout_upi_id is 'UPI ID the seller is paid on (their earnings from UPI orders, after commission)';
