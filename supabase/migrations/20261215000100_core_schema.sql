-- CampCart core schema.
-- Money is stored as integer paise (₹1 = 100 paise) to avoid floating-point errors.
-- All business writes go through the FastAPI backend; clients only read via RLS (see next migration).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
create type public.app_role as enum ('buyer', 'seller', 'admin');
create type public.account_status as enum ('active', 'suspended');
create type public.seller_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.product_status as enum ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'suspended', 'inactive');
create type public.order_status as enum ('pending', 'confirmed', 'ready_for_collection', 'completed', 'cancelled');
create type public.payment_method as enum ('pay_on_collection', 'online');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded');
create type public.payout_status as enum ('requested', 'processing', 'paid', 'failed', 'cancelled');
create type public.complaint_type as enum ('order_issue', 'product_report', 'seller_report', 'buyer_report', 'payment_issue', 'other');
create type public.complaint_status as enum ('open', 'investigating', 'resolved', 'rejected');

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- users
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text,
  phone text check (phone is null or phone ~ '^\+?[0-9]{10,15}$'),
  avatar_path text,
  status public.account_status not null default 'active',
  suspended_reason text,
  accepted_terms_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));
create index profiles_created_at_idx on public.profiles (created_at);

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);

-- Role check used by RLS. SECURITY DEFINER so policies on user_roles don't recurse.
create or replace function public.has_role(check_role public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and ur.role = check_role and p.status = 'active'
  )
$$;

-- Every new auth user gets a profile and the buyer role.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, phone, accepted_terms_at)
  values (
    new.id,
    coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''),
    new.email,
    case when (new.raw_user_meta_data ->> 'phone') ~ '^\+?[0-9]{10,15}$'
         then new.raw_user_meta_data ->> 'phone' end,
    case when (new.raw_user_meta_data ->> 'accepted_terms') = 'true' then now() end
  );
  insert into public.user_roles (user_id, role) values (new.id, 'buyer');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- sellers
create table public.seller_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  store_name text not null check (char_length(store_name) between 2 and 80),
  description text check (char_length(description) <= 1000),
  college_id_number text not null check (char_length(college_id_number) between 2 and 40),
  department text check (char_length(department) <= 80),
  pickup_location text not null check (char_length(pickup_location) between 2 and 200),
  status public.seller_status not null default 'pending',
  rejection_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  accepted_terms_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index seller_profiles_store_name_key on public.seller_profiles (lower(store_name));
create index seller_profiles_status_idx on public.seller_profiles (status);

create table public.seller_verification_documents (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  doc_type text not null check (doc_type in ('college_id', 'government_id', 'other')),
  storage_path text not null,
  created_at timestamptz not null default now()
);
create index seller_docs_seller_idx on public.seller_verification_documents (seller_id);

-- ---------------------------------------------------------------- catalogue
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text check (char_length(description) <= 300),
  image_path text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index categories_name_key on public.categories (lower(btrim(name)));
create unique index categories_slug_key on public.categories (slug);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles(user_id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  price_paise int not null check (price_paise > 0 and price_paise <= 100000000),
  discount_price_paise int check (discount_price_paise is null or (discount_price_paise > 0 and discount_price_paise < price_paise)),
  stock int not null default 0 check (stock >= 0 and stock <= 100000),
  status public.product_status not null default 'draft',
  rejection_reason text,
  required_corrections text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  submitted_at timestamptz,
  sold_count int not null default 0 check (sold_count >= 0),
  is_featured boolean not null default false,   -- set by admin only
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_seller_idx on public.products (seller_id, status);
create index products_public_idx on public.products (status, category_id, created_at desc);
create index products_price_idx on public.products (status, price_paise);
create index products_popular_idx on public.products (status, sold_count desc);
create index products_search_idx on public.products using gin (search_vector);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  position int not null default 0 check (position between 0 and 9),
  created_at timestamptz not null default now(),
  unique (product_id, position)
);

create table public.product_attributes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  value text not null check (char_length(value) between 1 and 200),
  unique (product_id, name)
);

-- Approval history (Draft → Submitted → Under review → Approved/Rejected …).
create table public.product_moderation_events (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products(id) on delete cascade,
  from_status public.product_status,
  to_status public.product_status not null,
  actor_id uuid references public.profiles(id),
  reason text,
  created_at timestamptz not null default now()
);
create index product_moderation_product_idx on public.product_moderation_events (product_id, created_at);

-- ---------------------------------------------------------------- cart & wishlist
create table public.cart_items (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity int not null check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.wishlist_items (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ---------------------------------------------------------------- orders
create sequence public.order_number_seq;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('CC' || lpad(nextval('public.order_number_seq')::text, 8, '0')),
  checkout_id uuid not null,               -- one checkout can create one order per seller
  idempotency_key text not null,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  seller_id uuid not null references public.seller_profiles(user_id) on delete restrict,
  status public.order_status not null default 'pending',
  payment_method public.payment_method not null,
  payment_status public.payment_status not null default 'pending',
  subtotal_paise int not null check (subtotal_paise > 0),
  commission_rate_bps int not null check (commission_rate_bps between 0 and 5000),
  commission_paise int not null check (commission_paise >= 0),
  seller_earning_paise int not null check (seller_earning_paise >= 0),
  total_paise int not null check (total_paise > 0),
  contact_name text not null,
  contact_phone text not null,
  buyer_note text check (char_length(buyer_note) <= 500),
  pickup_location text not null,
  cancel_reason text,
  cancelled_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (commission_paise + seller_earning_paise = subtotal_paise),
  check (buyer_id <> seller_id),
  unique (buyer_id, idempotency_key, seller_id)
);
create index orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index orders_seller_idx on public.orders (seller_id, status, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_checkout_idx on public.orders (checkout_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,                -- snapshot at purchase time
  unit_price_paise int not null check (unit_price_paise > 0),
  quantity int not null check (quantity between 1 and 99),
  line_total_paise int not null check (line_total_paise = unit_price_paise * quantity),
  unique (order_id, product_id)
);
create index order_items_product_idx on public.order_items (product_id);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_id uuid references public.profiles(id),
  note text,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- ---------------------------------------------------------------- money
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null check (provider in ('cash_on_collection', 'cashfree', 'razorpay')),
  provider_order_id text,
  provider_payment_id text,
  amount_paise int not null check (amount_paise > 0),
  status public.payment_status not null default 'pending',
  recorded_by uuid references public.profiles(id),
  failure_reason text,
  raw_event jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id);
create index payments_status_idx on public.payments (status, created_at desc);
create unique index payments_provider_payment_key on public.payments (provider, provider_payment_id) where provider_payment_id is not null;
-- At most one successful payment per order.
create unique index payments_one_paid_per_order on public.payments (order_id) where status = 'paid';

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  amount_paise int not null check (amount_paise > 0),
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  reason text not null,
  provider_refund_id text,
  processed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index refunds_order_idx on public.refunds (order_id);

create table public.seller_payouts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles(user_id) on delete restrict,
  amount_paise int not null check (amount_paise > 0),
  status public.payout_status not null default 'requested',
  reference text,                         -- bank/UPI transaction reference entered by admin
  note text,
  processed_by uuid references public.profiles(id),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index seller_payouts_seller_idx on public.seller_payouts (seller_id, created_at desc);
create index seller_payouts_status_idx on public.seller_payouts (status);

-- ---------------------------------------------------------------- reviews
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (order_id, product_id)
);
create index reviews_product_idx on public.reviews (product_id, created_at desc);

-- ---------------------------------------------------------------- complaints & disputes
create sequence public.complaint_number_seq;

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  complaint_number text not null unique default ('CMP' || lpad(nextval('public.complaint_number_seq')::text, 7, '0')),
  raised_by uuid not null references public.profiles(id) on delete restrict,
  type public.complaint_type not null,
  order_id uuid references public.orders(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  against_user_id uuid references public.profiles(id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 150),
  description text not null check (char_length(description) between 10 and 4000),
  status public.complaint_status not null default 'open',
  assigned_admin_id uuid references public.profiles(id),
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index complaints_status_idx on public.complaints (status, created_at desc);
create index complaints_raised_by_idx on public.complaints (raised_by, created_at desc);
create index complaints_against_idx on public.complaints (against_user_id);

create table public.complaint_evidence (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id),
  storage_path text not null,
  created_at timestamptz not null default now()
);

-- Resolution history and notes. is_internal = visible to admins only.
create table public.complaint_notes (
  id bigint generated always as identity primary key,
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  note text not null check (char_length(note) between 1 and 4000),
  is_internal boolean not null default true,
  status_change public.complaint_status,
  created_at timestamptz not null default now()
);
create index complaint_notes_idx on public.complaint_notes (complaint_id, created_at);

-- ---------------------------------------------------------------- notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- ---------------------------------------------------------------- admin
create table public.admin_activity_logs (
  id bigint generated always as identity primary key,
  admin_id uuid not null references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);
create index admin_logs_created_idx on public.admin_activity_logs (created_at desc);
create index admin_logs_admin_idx on public.admin_activity_logs (admin_id, created_at desc);
create index admin_logs_entity_idx on public.admin_activity_logs (entity_type, entity_id);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
-- Configuration, not sample data: 5% commission (500 basis points), changeable by admin.
insert into public.platform_settings (key, value) values ('commission_rate_bps', '500'::jsonb);

-- ---------------------------------------------------------------- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','seller_profiles','categories','products','cart_items',
                           'orders','payments','refunds','seller_payouts','complaints']
  loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
  end loop;
end $$;
