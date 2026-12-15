# Database schema

Supabase project **campcart** (`ptzjfymlhixeizixruvn`, region ap-south-1 / Mumbai). Migrations in `supabase/migrations/`, applied in order:

| Migration | Contents |
|---|---|
| `20261215000100_core_schema.sql` | enums, 25 tables, constraints, indexes, `updated_at` triggers, new-user trigger, default commission setting |
| `20261215000200_rls_policies.sql` | enable RLS everywhere, revoke client writes, read policies |
| `20261215000300_storage.sql` | 5 storage buckets + upload/read/delete policies |
| `20261215000400_rls_hardening.sql` | move RLS helpers to non-exposed `private` schema, `(select auth.uid())` per-query evaluation, merged product policy, FK indexes |

All migrations are additive. None drops a table or deletes data.

## Conventions

- Money: `int` paise. Every amount has a `check (> 0)` or `(>= 0)`.
- Every table has a primary key, `created_at`, and (where rows change) `updated_at` maintained by trigger.
- Foreign keys use `on delete restrict` for financial history (orders, payments, payouts) so nothing financial can disappear by cascade, and `cascade` for owned child rows (images, cart items).

## Tables

| Table | Purpose | Notable constraints |
|---|---|---|
| `profiles` | One per auth user: name, email, phone, avatar, `status` (active/suspended) | phone regex; FK to `auth.users` |
| `user_roles` | `(user_id, role)`; roles: buyer, seller, admin | PK on pair; seller role exists only while seller is approved |
| `seller_profiles` | Store name, college ID number, department, pickup location, verification `status`, reviewer, reason | unique `lower(store_name)` |
| `seller_verification_documents` | Paths of ID documents in the private `seller-documents` bucket | |
| `categories` | Admin-managed categories | unique `lower(btrim(name))`, unique slug, slug format check |
| `products` | Listing, price/discount, stock, moderation `status`, rejection reason, required corrections, `is_featured`, generated `search_vector` | `discount < price`, `stock >= 0`, GIN search index |
| `product_images` | Up to 10 ordered photos per product | unique `(product_id, position)` |
| `product_attributes` | Name/value pairs | unique per product |
| `product_moderation_events` | Full approval history (from → to, actor, reason) | |
| `cart_items` | Cart per user (no separate carts table needed) | PK `(user_id, product_id)`, qty 1–99 |
| `wishlist_items` | Saved products | PK `(user_id, product_id)` |
| `orders` | One per seller per checkout; status, payment method/status, totals, commission snapshot, contact, pickup location | `commission + seller_earning = subtotal`, `buyer <> seller`, unique `(buyer, idempotency_key, seller)` |
| `order_items` | Product snapshot (name, unit price) at purchase time | `line_total = unit × qty` |
| `order_status_history` | Every status change with actor and note | |
| `payments` | Verified payments (cash on collection now; gateway later) | one `paid` payment per order; unique gateway payment id |
| `refunds` | Refunds against payments | |
| `seller_payouts` | Seller withdrawal requests and admin processing with bank/UPI reference | |
| `reviews` | Rating 1–5 by buyers of completed orders | unique `(order_id, product_id)` |
| `complaints` | Disputes, reports (product/seller/buyer), payment issues; assigned admin, resolution | |
| `complaint_evidence` | Files in the private `complaint-evidence` bucket | |
| `complaint_notes` | Conversation + internal admin notes (`is_internal`) + status changes | |
| `notifications` | In-app notifications per user | partial index on unread |
| `push_tokens` | Expo push tokens per device | |
| `admin_activity_logs` | Admin id, action, entity, details JSON, IP, timestamp | |
| `platform_settings` | Key/value config, e.g. `commission_rate_bps = 500` | |

The spec's separate `carts`, `wishlists`, `commissions` and `reports` tables were folded in: cart/wishlist rows key directly on the user, commission is stored on each order (with the rate used), and reports are computed from source tables so they can never disagree with them. `addresses` is omitted because fulfilment is campus pickup.

## Row Level Security

Every table has RLS enabled, and `anon`/`authenticated` have **no insert/update/delete privileges at all**, so the publishable key cannot write anything. Read access:

| Who | Can read |
|---|---|
| Anyone | Active categories; approved products of approved, active sellers; their images, attributes, reviews |
| A signed-in user | Their own profile, roles, cart, wishlist, notifications, push tokens, complaints (without internal notes), orders where they are buyer or seller (+ items, history, payments, refunds) |
| A seller | Their own products in any status, moderation history, seller profile, documents, payouts |
| An active admin | Everything, including activity logs and settings |

Role checks use `private.has_role()`, a `SECURITY DEFINER` function in a schema PostgREST doesn't expose. A suspended account fails every role check. Tested in `backend/tests/test_rls.py` by querying as the real `anon`/`authenticated` roles.

## Storage

| Bucket | Public | Upload | Read |
|---|---|---|---|
| `product-images` | yes | approved sellers, own folder only | public URL |
| `avatars` | yes | own folder | public URL |
| `category-images` | yes | admins | public URL |
| `seller-documents` | **no** | own folder | owner or admin via 2-minute signed URL |
| `complaint-evidence` | **no** | own folder | owner or admin via signed URL |

Limits: 5 MB (2 MB for avatars/categories), JPEG/PNG/WebP (+ PDF for documents and evidence).

## Backup and recovery

- Supabase free tier keeps daily backups for 7 days (Pro adds point-in-time recovery). Check: Dashboard → Database → Backups.
- Before any risky change, take a logical dump: `pg_dump "$DATABASE_URL" --schema=public --format=custom -f campcart-$(date +%F).dump`.
- Restore into a new project with `pg_restore`, then re-apply storage policies from migration `0300`/`0400`.
- Migrations are the schema's source of truth; a fresh project can be rebuilt by applying them in order.
