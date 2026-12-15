-- Row Level Security.
-- Model: the mobile/admin clients hold only the publishable (anon) key. Through it they may
-- READ public catalogue data and their OWN rows. They can never write directly: every insert/
-- update/delete goes through the FastAPI backend, which verifies the JWT, checks roles from the
-- database (never from the client) and enforces business rules (stock, prices, state machines).

-- ---------------------------------------------------------------- security-definer helpers
create or replace function public.is_seller_active(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.seller_profiles s join public.profiles p on p.id = s.user_id
    where s.user_id = sid and s.status = 'approved' and p.status = 'active')
$$;

create or replace function public.is_product_public(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.products pr
    where pr.id = pid and pr.status = 'approved' and public.is_seller_active(pr.seller_id))
$$;

create or replace function public.owns_product(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products where id = pid and seller_id = auth.uid())
$$;

create or replace function public.can_access_order(oid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o
    where o.id = oid and (o.buyer_id = auth.uid() or o.seller_id = auth.uid()))
    or public.has_role('admin')
$$;

create or replace function public.can_access_complaint(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.complaints c where c.id = cid and c.raised_by = auth.uid())
    or public.has_role('admin')
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- lock everything down first
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on all sequences in schema public from anon, authenticated;

-- ---------------------------------------------------------------- public catalogue (anon + authenticated)
grant select on public.categories, public.products, public.product_images,
               public.product_attributes, public.reviews to anon, authenticated;

create policy "public reads active categories" on public.categories
  for select to anon, authenticated using (is_active or public.has_role('admin'));

create policy "public reads approved products" on public.products
  for select to anon, authenticated using (status = 'approved' and public.is_seller_active(seller_id));
create policy "seller reads own products" on public.products
  for select to authenticated using (seller_id = auth.uid());
create policy "admin reads all products" on public.products
  for select to authenticated using (public.has_role('admin'));

create policy "read images of visible products" on public.product_images
  for select to anon, authenticated
  using (public.is_product_public(product_id) or public.owns_product(product_id) or public.has_role('admin'));

create policy "read attributes of visible products" on public.product_attributes
  for select to anon, authenticated
  using (public.is_product_public(product_id) or public.owns_product(product_id) or public.has_role('admin'));

create policy "read reviews of visible products" on public.reviews
  for select to anon, authenticated
  using (public.is_product_public(product_id) or public.has_role('admin'));

-- ---------------------------------------------------------------- authenticated, own rows only
grant select on public.profiles, public.user_roles, public.seller_profiles,
               public.seller_verification_documents, public.product_moderation_events,
               public.cart_items, public.wishlist_items, public.orders, public.order_items,
               public.order_status_history, public.payments, public.refunds, public.seller_payouts,
               public.complaints, public.complaint_evidence, public.complaint_notes,
               public.notifications, public.push_tokens, public.admin_activity_logs,
               public.platform_settings
  to authenticated;

create policy "own profile or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.has_role('admin'));

create policy "own roles or admin" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.has_role('admin'));

create policy "own seller profile or admin" on public.seller_profiles
  for select to authenticated using (user_id = auth.uid() or public.has_role('admin'));

create policy "own verification docs or admin" on public.seller_verification_documents
  for select to authenticated using (seller_id = auth.uid() or public.has_role('admin'));

create policy "own product history or admin" on public.product_moderation_events
  for select to authenticated using (public.owns_product(product_id) or public.has_role('admin'));

create policy "own cart" on public.cart_items
  for select to authenticated using (user_id = auth.uid());

create policy "own wishlist" on public.wishlist_items
  for select to authenticated using (user_id = auth.uid());

create policy "order parties or admin" on public.orders
  for select to authenticated
  using (buyer_id = auth.uid() or seller_id = auth.uid() or public.has_role('admin'));

create policy "order items for order parties" on public.order_items
  for select to authenticated using (public.can_access_order(order_id));

create policy "order history for order parties" on public.order_status_history
  for select to authenticated using (public.can_access_order(order_id));

create policy "payments for order parties" on public.payments
  for select to authenticated using (public.can_access_order(order_id));

create policy "refunds for order parties" on public.refunds
  for select to authenticated using (public.can_access_order(order_id));

create policy "own payouts or admin" on public.seller_payouts
  for select to authenticated using (seller_id = auth.uid() or public.has_role('admin'));

create policy "own complaints or admin" on public.complaints
  for select to authenticated using (raised_by = auth.uid() or public.has_role('admin'));

create policy "complaint evidence for complainant or admin" on public.complaint_evidence
  for select to authenticated using (public.can_access_complaint(complaint_id));

create policy "public notes for complainant, all notes for admin" on public.complaint_notes
  for select to authenticated
  using (public.has_role('admin') or (not is_internal and public.can_access_complaint(complaint_id)));

create policy "own notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid());

create policy "own push tokens" on public.push_tokens
  for select to authenticated using (user_id = auth.uid());

create policy "admins read activity logs" on public.admin_activity_logs
  for select to authenticated using (public.has_role('admin'));

create policy "admins read settings" on public.platform_settings
  for select to authenticated using (public.has_role('admin'));
