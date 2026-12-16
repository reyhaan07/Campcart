# CampCart API reference

Generated from the FastAPI app (`app.openapi()`), so it matches the code. Interactive docs: `/docs` when `ENVIRONMENT` is not `production`.

## Conventions

- Base URL: `https://<api-host>/api/v1` (health check at `/health`).
- Auth: `Authorization: Bearer <Supabase access token>`. Roles are read from the database on every request; anything the client says about its role is ignored.
- Money: integer **paise** (`14950` = ₹149.50) in every request and response. Prices and totals are always computed by the server.
- Lists: `?page=1&page_size=20` (max 50) → `{items, page, page_size, total, pages}`.
- Errors: `{"error": {"code": "...", "message": "...", "details": ...}}` with 400 (rule broken), 401 (no/expired token), 403 (role), 404 (missing or not yours), 409 (conflict, invalid status change, stock), 422 (validation), 429 (rate limit), 502 (payment gateway error or unreachable), 503 (online payments not configured).
- Unknown fields in a request body are rejected (422), so clients cannot sneak in `price`, `status`, `role`, etc.

## Health

Access: **Public**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| GET | `/health` | — | — |

## Catalog

Access: **Public**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| GET | `/api/v1/catalog/categories` | — | — |
| GET | `/api/v1/catalog/products` | `q`, `category_id`, `seller_id`, `min_price_paise`, `max_price_paise`, `in_stock`, `on_offer`, `sort`, `page`, `page_size` | — |
| GET | `/api/v1/catalog/home` | — | — |
| GET | `/api/v1/catalog/products/{product_id}` | — | — |
| GET | `/api/v1/catalog/sellers/{seller_id}` | — | — |
| GET | `/api/v1/catalog/sellers` | `q` | — |

## Account

Access: **Signed in**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| GET | `/api/v1/me` | — | — |
| PATCH | `/api/v1/me` | — | `ProfileUpdate` |
| GET | `/api/v1/notifications` | `unread_only`, `page`, `page_size` | — |
| POST | `/api/v1/notifications/{notification_id}/read` | — | — |
| POST | `/api/v1/notifications/read-all` | — | — |
| POST | `/api/v1/push-tokens` | — | `PushTokenIn` |
| DELETE | `/api/v1/push-tokens/{token}` | — | — |

## Cart

Access: **Signed in**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| GET | `/api/v1/cart` | — | — |
| DELETE | `/api/v1/cart` | — | — |
| PUT | `/api/v1/cart/items/{product_id}` | — | `CartItemUpdate` |
| DELETE | `/api/v1/cart/items/{product_id}` | — | — |
| GET | `/api/v1/wishlist` | — | — |
| POST | `/api/v1/wishlist` | — | `WishlistAdd` |
| DELETE | `/api/v1/wishlist/{product_id}` | — | — |

## Orders

Access: **Signed in (buyer of the order)**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| POST | `/api/v1/orders/checkout` | — | `CheckoutRequest` |
| GET | `/api/v1/orders` | `status`, `page`, `page_size` | — |
| GET | `/api/v1/orders/{order_id}` | — | — |
| POST | `/api/v1/orders/{order_id}/cancel` | — | `CancelRequest` |
| POST | `/api/v1/orders/{order_id}/pay` | — | `PayRequest` (optional) |
| POST | `/api/v1/orders/{order_id}/reviews` | — | `ReviewIn` |

`/pay` starts or resumes online payment for a pending online order. It returns `{provider, provider_order_id, amount_paise, key_id, checkout_url, expires_in_minutes}`; open `checkout_url` in an in-app browser. Calling it again returns the same Razorpay order.

## Payments

Access: **Public**. The callback is signed by Razorpay checkout and the webhook by Razorpay's webhook secret; both are verified.

| Method | Path | Query parameters | Body |
|---|---|---|---|
| GET | `/api/v1/payments/config` | — | — |
| GET | `/api/v1/payments/razorpay/checkout/{provider_order_id}` | `return` | — (HTML page) |
| POST | `/api/v1/payments/razorpay/callback` | `return` | form: `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` or `error[...]` |
| POST | `/api/v1/payments/razorpay/webhook` | — | Razorpay event (header `X-Razorpay-Signature`) |

The callback redirects (303) to the app: `campcart://payment/result?status=paid|failed&order=<id>`. Only `campcart://` and `exp(s)://` return links are honoured; anything else falls back to `campcart://payment/result`. Webhook events handled: `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`. They are idempotent, so duplicates are ignored.

## Complaints

Access: **Signed in**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| GET | `/api/v1/complaints` | — | — |
| POST | `/api/v1/complaints` | — | `ComplaintIn` |
| GET | `/api/v1/complaints/{complaint_id}` | — | — |
| POST | `/api/v1/complaints/{complaint_id}/messages` | — | `ComplaintMessage` |

## Seller

Access: **Approved seller (except apply/application: any signed-in user)**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| POST | `/api/v1/seller/apply` | — | `SellerApplication` |
| GET | `/api/v1/seller/application` | — | — |
| PATCH | `/api/v1/seller/profile` | — | `SellerProfileUpdate` |
| GET | `/api/v1/seller/dashboard` | — | — |
| GET | `/api/v1/seller/earnings` | `page`, `page_size` | — |
| POST | `/api/v1/seller/payouts` | — | `PayoutRequest` |
| GET | `/api/v1/seller/products` | `status`, `q`, `page`, `page_size` | — |
| POST | `/api/v1/seller/products` | — | `ProductIn` |
| GET | `/api/v1/seller/products/{product_id}` | — | — |
| PATCH | `/api/v1/seller/products/{product_id}` | — | `ProductPatch` |
| DELETE | `/api/v1/seller/products/{product_id}` | — | — |
| POST | `/api/v1/seller/products/{product_id}/submit` | — | — |
| POST | `/api/v1/seller/products/{product_id}/deactivate` | — | — |
| POST | `/api/v1/seller/products/{product_id}/activate` | — | — |
| GET | `/api/v1/seller/orders` | `status`, `q`, `page`, `page_size` | — |
| GET | `/api/v1/seller/orders/{order_id}` | — | — |
| POST | `/api/v1/seller/orders/{order_id}/accept` | — | `OrderNote` |
| POST | `/api/v1/seller/orders/{order_id}/reject` | — | `CancelRequest` |
| POST | `/api/v1/seller/orders/{order_id}/ready` | — | `OrderNote` |
| POST | `/api/v1/seller/orders/{order_id}/complete` | — | `CompleteOrder` |
| POST | `/api/v1/seller/orders/{order_id}/cancel` | — | `CancelRequest` |
| GET | `/api/v1/seller/complaints` | — | — |
| POST | `/api/v1/seller/complaints/{complaint_id}/reply` | — | `ComplaintMessage` |

## Admin

Access: **Administrator**

| Method | Path | Query parameters | Body |
|---|---|---|---|
| POST | `/api/v1/admin/session` | — | — |
| GET | `/api/v1/admin/dashboard` | — | — |
| GET | `/api/v1/admin/users` | `q`, `role`, `status`, `page`, `page_size` | — |
| GET | `/api/v1/admin/users/{user_id}` | — | — |
| POST | `/api/v1/admin/users/{user_id}/suspend` | — | `ReasonIn` |
| POST | `/api/v1/admin/users/{user_id}/reactivate` | — | — |
| GET | `/api/v1/admin/sellers` | `status`, `q`, `page`, `page_size` | — |
| GET | `/api/v1/admin/sellers/{seller_id}` | — | — |
| POST | `/api/v1/admin/sellers/{seller_id}/approve` | — | — |
| POST | `/api/v1/admin/sellers/{seller_id}/reject` | — | `ReasonIn` |
| POST | `/api/v1/admin/sellers/{seller_id}/suspend` | — | `ReasonIn` |
| POST | `/api/v1/admin/sellers/{seller_id}/reactivate` | — | — |
| GET | `/api/v1/admin/products` | `status`, `q`, `category_id`, `seller_id`, `reported`, `page`, `page_size` | — |
| GET | `/api/v1/admin/products/{product_id}` | — | — |
| POST | `/api/v1/admin/products/{product_id}/start-review` | — | — |
| POST | `/api/v1/admin/products/{product_id}/approve` | — | — |
| POST | `/api/v1/admin/products/{product_id}/reject` | — | `ProductRejection` |
| POST | `/api/v1/admin/products/{product_id}/suspend` | — | `ReasonIn` |
| POST | `/api/v1/admin/products/{product_id}/unsuspend` | — | — |
| POST | `/api/v1/admin/products/{product_id}/feature` | — | `FeatureIn` |
| GET | `/api/v1/admin/categories` | — | — |
| POST | `/api/v1/admin/categories` | — | `CategoryIn` |
| PATCH | `/api/v1/admin/categories/{category_id}` | — | `CategoryPatch` |
| GET | `/api/v1/admin/orders` | `status`, `payment_status`, `q`, `date_from`, `date_to`, `page`, `page_size` | — |
| GET | `/api/v1/admin/orders/{order_id}` | — | — |
| POST | `/api/v1/admin/orders/{order_id}/cancel` | — | `AdminCancel` |
| POST | `/api/v1/admin/orders/{order_id}/refund` | — | — |
| GET | `/api/v1/admin/finance/summary` | — | — |
| GET | `/api/v1/admin/finance/payments` | `status`, `q`, `page`, `page_size` | — |
| GET | `/api/v1/admin/finance/payouts` | `status`, `page`, `page_size` | — |
| PATCH | `/api/v1/admin/finance/payouts/{payout_id}` | — | `PayoutUpdate` |
| GET | `/api/v1/admin/complaints` | `status`, `type`, `assigned_to_me`, `q`, `page`, `page_size` | — |
| GET | `/api/v1/admin/complaints/{complaint_id}` | — | — |
| PATCH | `/api/v1/admin/complaints/{complaint_id}` | — | `ComplaintUpdate` |
| GET | `/api/v1/admin/reports/{kind}` | `date_from`, `date_to`, `period`, `format` | — |
| GET | `/api/v1/admin/activity-logs` | `action`, `entity_type`, `page`, `page_size` | — |
| GET | `/api/v1/admin/settings` | — | — |
| PUT | `/api/v1/admin/settings/commission` | — | `CommissionIn` |

## Request bodies

- **AdminCancel**: `reason`* (string)
- **Attribute**: `name`* (string), `value`* (string)
- **CancelRequest**: `reason`* (string)
- **CartItemUpdate**: `quantity`* (integer)
- **CategoryIn**: `name`* (string), `slug` (string/null), `description` (string/null), `image_path` (string/null), `sort_order` (integer), `is_active` (boolean)
- **CategoryPatch**: `name` (string/null), `description` (string/null), `image_path` (string/null), `sort_order` (integer/null), `is_active` (boolean/null)
- **CheckoutItem**: `product_id`* (string), `quantity`* (integer)
- **CheckoutRequest**: `idempotency_key`* (string), `contact_name`* (string), `contact_phone`* (string), `buyer_note` (string/null), `payment_method` (pay_on_collection \| online), `items` (array/null)
- **PayRequest**: `return_url` (string/null; app link only)
- **CommissionIn**: `commission_rate_bps`* (integer)
- **ComplaintIn**: `type`* (order_issue \| product_report \| seller_report \| buyer_report \| payment_issue \| other), `order_id` (string/null), `product_id` (string/null), `against_user_id` (string/null), `subject`* (string), `description`* (string), `evidence_paths` (array)
- **ComplaintMessage**: `message`* (string)
- **ComplaintUpdate**: `status` (string/null), `assign_to_me` (boolean/null), `note` (string/null), `note_is_internal` (boolean), `resolution` (string/null)
- **CompleteOrder**: `payment_received`* (must be True)
- **FeatureIn**: `is_featured`* (boolean)
- **OrderNote**: `note` (string/null)
- **PayoutRequest**: `amount_paise`* (integer), `note` (string/null)
- **PayoutUpdate**: `status`* (processing \| paid \| failed \| cancelled), `reference` (string/null), `note` (string/null)
- **ProductIn**: `name`* (string), `description` (string), `category_id`* (string), `price_paise`* (integer), `discount_price_paise` (integer/null), `stock`* (integer), `attributes` (array), `image_paths` (array)
- **ProductPatch**: `name` (string/null), `description` (string/null), `category_id` (string/null), `price_paise` (integer/null), `discount_price_paise` (integer/null), `clear_discount` (boolean), `stock` (integer/null), `attributes` (array/null), `image_paths` (array/null)
- **ProductRejection**: `reason`* (string), `required_corrections` (string/null)
- **ProfileUpdate**: `full_name` (string/null), `phone` (string/null), `avatar_path` (string/null), `accept_terms` (boolean/null)
- **PushTokenIn**: `token`* (string), `platform`* (ios \| android \| web)
- **ReasonIn**: `reason`* (string)
- **ReviewIn**: `product_id`* (string), `rating`* (integer), `comment` (string/null)
- **SellerApplication**: `store_name`* (string), `description` (string/null), `college_id_number`* (string), `department` (string/null), `pickup_location`* (string), `accept_terms`* (must be True), `documents`* (array)
- **SellerDocument**: `doc_type`* (college_id \| government_id \| other), `storage_path`* (string)
- **SellerProfileUpdate**: `description` (string/null), `pickup_location` (string/null)
- **WishlistAdd**: `product_id`* (string)

`*` = required.
