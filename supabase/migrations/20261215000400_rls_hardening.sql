-- Hardening after Supabase advisor review:
--  1. RLS helper functions move to a `private` schema that PostgREST does not expose, so they can't be
--     called as /rest/v1/rpc/* endpoints.
--  2. Policies use (select auth.uid()) so it is evaluated once per query, not once per row.
--  3. The three product read policies are merged into one.
--  4. Indexes for foreign keys used in joins and cascades.

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.has_role(check_role public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.user_id = (select auth.uid()) and ur.role = check_role and p.status = 'active')
$$;

create or replace function private.is_seller_active(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.seller_profiles s join public.profiles p on p.id = s.user_id
    where s.user_id = sid and s.status = 'approved' and p.status = 'active')
$$;

create or replace function private.is_product_public(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.products pr
    where pr.id = pid and pr.status = 'approved' and private.is_seller_active(pr.seller_id))
$$;

create or replace function private.owns_product(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products where id = pid and seller_id = (select auth.uid()))
$$;

create or replace function private.can_access_order(oid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o
    where o.id = oid and (o.buyer_id = (select auth.uid()) or o.seller_id = (select auth.uid())))
    or private.has_role('admin')
$$;

create or replace function private.can_access_complaint(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.complaints c where c.id = cid and c.raised_by = (select auth.uid()))
    or private.has_role('admin')
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------- replace policies
drop policy "public reads active categories" on public.categories;
drop policy "public reads approved products" on public.products;
drop policy "seller reads own products" on public.products;
drop policy "admin reads all products" on public.products;
drop policy "read images of visible products" on public.product_images;
drop policy "read attributes of visible products" on public.product_attributes;
drop policy "read reviews of visible products" on public.reviews;
drop policy "own profile or admin" on public.profiles;
drop policy "own roles or admin" on public.user_roles;
drop policy "own seller profile or admin" on public.seller_profiles;
drop policy "own verification docs or admin" on public.seller_verification_documents;
drop policy "own product history or admin" on public.product_moderation_events;
drop policy "own cart" on public.cart_items;
drop policy "own wishlist" on public.wishlist_items;
drop policy "order parties or admin" on public.orders;
drop policy "order items for order parties" on public.order_items;
drop policy "order history for order parties" on public.order_status_history;
drop policy "payments for order parties" on public.payments;
drop policy "refunds for order parties" on public.refunds;
drop policy "own payouts or admin" on public.seller_payouts;
drop policy "own complaints or admin" on public.complaints;
drop policy "complaint evidence for complainant or admin" on public.complaint_evidence;
drop policy "public notes for complainant, all notes for admin" on public.complaint_notes;
drop policy "own notifications" on public.notifications;
drop policy "own push tokens" on public.push_tokens;
drop policy "admins read activity logs" on public.admin_activity_logs;
drop policy "admins read settings" on public.platform_settings;

create policy "read active categories" on public.categories for select to anon, authenticated
  using (is_active or private.has_role('admin'));

create policy "read visible products" on public.products for select to anon, authenticated
  using ((status = 'approved' and private.is_seller_active(seller_id))
         or seller_id = (select auth.uid())
         or private.has_role('admin'));

create policy "read images of visible products" on public.product_images for select to anon, authenticated
  using (private.is_product_public(product_id) or private.owns_product(product_id) or private.has_role('admin'));
create policy "read attributes of visible products" on public.product_attributes for select to anon, authenticated
  using (private.is_product_public(product_id) or private.owns_product(product_id) or private.has_role('admin'));
create policy "read reviews of visible products" on public.reviews for select to anon, authenticated
  using (private.is_product_public(product_id) or private.has_role('admin'));

create policy "own profile or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.has_role('admin'));
create policy "own roles or admin" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role('admin'));
create policy "own seller profile or admin" on public.seller_profiles for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role('admin'));
create policy "own verification docs or admin" on public.seller_verification_documents for select to authenticated
  using (seller_id = (select auth.uid()) or private.has_role('admin'));
create policy "own product history or admin" on public.product_moderation_events for select to authenticated
  using (private.owns_product(product_id) or private.has_role('admin'));
create policy "own cart" on public.cart_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own wishlist" on public.wishlist_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy "order parties or admin" on public.orders for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()) or private.has_role('admin'));
create policy "order items for order parties" on public.order_items for select to authenticated
  using (private.can_access_order(order_id));
create policy "order history for order parties" on public.order_status_history for select to authenticated
  using (private.can_access_order(order_id));
create policy "payments for order parties" on public.payments for select to authenticated
  using (private.can_access_order(order_id));
create policy "refunds for order parties" on public.refunds for select to authenticated
  using (private.can_access_order(order_id));
create policy "own payouts or admin" on public.seller_payouts for select to authenticated
  using (seller_id = (select auth.uid()) or private.has_role('admin'));
create policy "own complaints or admin" on public.complaints for select to authenticated
  using (raised_by = (select auth.uid()) or private.has_role('admin'));
create policy "complaint evidence for complainant or admin" on public.complaint_evidence for select to authenticated
  using (private.can_access_complaint(complaint_id));
create policy "public notes for complainant, all notes for admin" on public.complaint_notes for select to authenticated
  using (private.has_role('admin') or (not is_internal and private.can_access_complaint(complaint_id)));
create policy "own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own push tokens" on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "admins read activity logs" on public.admin_activity_logs for select to authenticated
  using (private.has_role('admin'));
create policy "admins read settings" on public.platform_settings for select to authenticated
  using (private.has_role('admin'));

-- Storage policies (only when the storage schema exists, i.e. on Supabase).
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "approved sellers upload product images" on storage.objects;
    drop policy if exists "admins upload category images" on storage.objects;
    drop policy if exists "read own or admin private files" on storage.objects;
    drop policy if exists "admins delete category images" on storage.objects;
    drop policy if exists "upload own avatar" on storage.objects;
    drop policy if exists "upload own seller documents" on storage.objects;
    drop policy if exists "upload own complaint evidence" on storage.objects;
    drop policy if exists "delete own files" on storage.objects;

    create policy "upload own avatar" on storage.objects for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy "approved sellers upload product images" on storage.objects for insert to authenticated
      with check (bucket_id = 'product-images' and (storage.foldername(name))[1] = (select auth.uid())::text
                  and private.has_role('seller'));
    create policy "admins upload category images" on storage.objects for insert to authenticated
      with check (bucket_id = 'category-images' and private.has_role('admin'));
    create policy "upload own seller documents" on storage.objects for insert to authenticated
      with check (bucket_id = 'seller-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy "upload own complaint evidence" on storage.objects for insert to authenticated
      with check (bucket_id = 'complaint-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy "read own or admin private files" on storage.objects for select to authenticated
      using (bucket_id in ('seller-documents', 'complaint-evidence')
             and ((storage.foldername(name))[1] = (select auth.uid())::text or private.has_role('admin')));
    create policy "delete own files" on storage.objects for delete to authenticated
      using (bucket_id in ('avatars', 'product-images', 'seller-documents', 'complaint-evidence')
             and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy "admins delete category images" on storage.objects for delete to authenticated
      using (bucket_id = 'category-images' and private.has_role('admin'));
  end if;
end $$;

drop function public.can_access_complaint(uuid);
drop function public.can_access_order(uuid);
drop function public.owns_product(uuid);
drop function public.is_product_public(uuid);
drop function public.is_seller_active(uuid);
drop function public.has_role(public.app_role);

-- ---------------------------------------------------------------- foreign-key indexes
create index if not exists cart_items_product_idx on public.cart_items (product_id);
create index if not exists wishlist_items_product_idx on public.wishlist_items (product_id);
create index if not exists products_category_idx on public.products (category_id);
create index if not exists complaints_order_idx on public.complaints (order_id);
create index if not exists complaints_product_idx on public.complaints (product_id);
create index if not exists complaints_assigned_idx on public.complaints (assigned_admin_id);
create index if not exists complaint_evidence_complaint_idx on public.complaint_evidence (complaint_id);
create index if not exists refunds_payment_idx on public.refunds (payment_id);
create index if not exists reviews_buyer_idx on public.reviews (buyer_id);
