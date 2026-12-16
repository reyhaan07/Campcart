-- Admin-UPI payment flow and seller settlement ledger. Additive only: no data is dropped or rewritten.
--
-- Payments:
--   * 'pay_on_collection' (cash to the seller at pickup), as before;
--   * 'admin_upi' (new): after the seller accepts, the buyer pays CampCart's UPI ID and submits the UPI
--     reference (UTR); an admin confirms it against the bank app.
-- Money between CampCart and each seller is a running balance:
--   CampCart owes the seller their earning on UPI orders; the seller owes CampCart commission on cash
--   orders; admins record settlements in either direction.

alter type public.payment_method add value if not exists 'admin_upi';

-- Payments may now come from the admin's UPI. Keep the old provider names so existing rows stay valid.
alter table public.payments drop constraint if exists payments_provider_check;
alter table public.payments add constraint payments_provider_check
  check (provider in ('cash_on_collection', 'admin_upi', 'cashfree', 'razorpay'));
-- Optional screenshot the buyer attaches to a UPI payment (path in the private 'payment-proofs' bucket).
alter table public.payments add column if not exists proof_path text;

-- ---------------------------------------------------------------- seller settlement ledger
create table if not exists public.seller_settlements (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles(user_id) on delete restrict,
  -- to_seller: CampCart paid the seller (their UPI earnings); from_seller: seller paid CampCart (commission)
  direction text not null check (direction in ('to_seller', 'from_seller')),
  amount_paise int not null check (amount_paise > 0),
  method text not null check (method in ('upi', 'cash', 'bank')),
  reference text check (char_length(reference) <= 100),
  note text check (char_length(note) <= 500),
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists seller_settlements_seller_idx on public.seller_settlements (seller_id, created_at desc);
create index if not exists seller_settlements_recorded_by_idx on public.seller_settlements (recorded_by);

alter table public.seller_settlements enable row level security;
revoke all on public.seller_settlements from anon, authenticated;
grant select on public.seller_settlements to authenticated;
create policy "own settlements or admin" on public.seller_settlements for select to authenticated
  using (seller_id = (select auth.uid()) or private.has_role('admin'));

-- ---------------------------------------------------------------- settings (configuration, not sample data)
insert into public.platform_settings (key, value) values
  ('admin_upi_id', '""'::jsonb),
  ('admin_upi_name', '"CampCart"'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- storage: payment screenshots (private)
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;

    drop policy if exists "upload own payment proofs" on storage.objects;
    create policy "upload own payment proofs" on storage.objects for insert to authenticated
      with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);

    drop policy if exists "read own or admin private files" on storage.objects;
    create policy "read own or admin private files" on storage.objects for select to authenticated
      using (bucket_id in ('seller-documents', 'complaint-evidence', 'payment-proofs')
             and ((storage.foldername(name))[1] = (select auth.uid())::text or private.has_role('admin')));
  end if;
end $$;
