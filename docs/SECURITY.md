# Security

Each item from the spec's audit list, what protects against it, and how it's verified.

| Risk | Protection | Verified by |
|---|---|---|
| Broken authentication | Supabase-issued JWTs verified on every request: signature (JWKS or HS256 secret), expiry, audience `authenticated`, issuer = project URL. `alg: none` and unknown algorithms are rejected. Deleted/unknown users → 401; suspended → 403. | `test_auth.py` (wrong signature, expired, wrong aud/iss, unsigned, garbage, deleted user, suspended) |
| Broken authorization / privilege escalation | Roles loaded from `user_roles` per request; role claims in the token or body are ignored. Admin routes require `require_admin`; seller routes require an **approved** seller. Only admins can grant the seller role; admin can only be granted in SQL. | `test_role_claims_in_token_are_ignored`, buyer/seller/pending-seller access tests, `test_seller_cannot_approve_own_product` |
| IDOR | Every query on user data filters by the caller's id; foreign records return **404** (not 403) so ids can't be probed. | `test_orders_are_private`, `test_seller_cannot_touch_other_sellers_products`, notification/complaint ownership tests |
| SQL injection | All SQL uses bound parameters; dynamic `ORDER BY`/`WHERE` fragments come only from server-side whitelists. | `test_search_input_is_parameterised`, `test_sort_value_is_whitelisted` |
| Payment / price manipulation | Clients can't send prices or totals (extra fields → 422). Checkout reads prices from the DB, computes commission server-side, enforces stock with row locks. No payment is marked paid without a verified record. Online payment returns 503 until Razorpay keys are configured. |
`test_checkout_uses_server_prices…`, `test_concurrent_checkouts_cannot_oversell`, `test_online_payment_is_refused_until_configured` |
| Online payment fraud (Razorpay) | The Razorpay order is created by the backend with the DB amount. A payment counts only after HMAC verification: Razorpay's checkout signature (key secret) or the webhook signature (webhook secret), compared in constant time. The gateway amount must match. Capture is idempotent, so duplicate events are ignored. The return redirect only goes to `campcart://` / `exp://` links (no open redirect). The checkout page escapes all buyer text. Secrets stay on the server; card/UPI data never touches CampCart. | `test_payments.py` (forged signature, bad webhook signature, amount mismatch, duplicate webhook + callback, return-URL check, page escaping and no secrets in the page) |
| Mass assignment | Pydantic models with `extra="forbid"`; status/role/owner fields aren't in any client schema. | `test_profile_update_cannot_change_role_or_status` |
| RLS vulnerabilities | RLS on every table, no client write privileges, helpers in a non-exposed schema, Supabase security advisor: **0 warnings**. | `test_rls.py` (7 tests), `get_advisors` |
| Insecure file uploads | Buckets restrict MIME type and size; storage policies force `<user-id>/` folders; private buckets for ID documents and evidence; backend checks path format and existence before linking. | `test_avatar_path_must_be_in_own_folder`, seller document path test |
| Exposed credentials | Apps only contain the **publishable** key. Service-role key is never used anywhere. DB password and JWT secret only in Render env vars (`sync: false`). `.env` files git-ignored. | Code review; `render.yaml` |
| XSS | React escapes output by default; no `dangerouslySetInnerHTML`. Admin sets `X-Frame-Options: DENY`, `nosniff`, `noindex`. | Code review |
| CSV / formula injection | Exported cells starting with `= + - @` are prefixed with `'`. | `test_csv_export_neutralises_formulas` |
| CSRF | Not applicable: auth is a bearer header, not cookies; CORS allows only configured origins and no credentials. | `test_cors_allows_only_configured_origins` |
| Session handling | Mobile stores the session in the OS keychain (SecureStore, chunked). Tokens auto-refresh in the foreground only. Any 401 signs the user out. Password change re-checks the current password. | Code review |
| Rate limiting | Per-IP sliding window (120/min default; 10/min for checkout and complaints, 5/min for seller applications). Uses the proxy-appended IP so `X-Forwarded-For` can't be spoofed to dodge it. | `test_rate_limiter`, `test_strict_endpoint_limit` |
| Information leakage | Unhandled errors return a generic message; DB errors aren't echoed; `/docs` disabled in production; internal complaint notes never sent to users. | `test_complaint_flow_hides_internal_notes` |
| Unauthorized admin access | Portal verifies admin via backend after login and signs out non-admins; every sensitive admin action is written to `admin_activity_logs` with admin id, IP and timestamp. Admins can't suspend themselves or other admins. | Playwright `a non-admin cannot enter the portal`; `test_admin_user_management` |

## Known limits

- The in-memory rate limiter is per instance. With more than one Render instance, move it to Redis / Render Key Value.
- Suspending a user blocks them in the API immediately; their Supabase session still exists until it expires (≤1 hour), but it can't do anything.
- Supabase Auth settings (email confirmation, password strength, leaked-password protection, rate limits) are configured in the Supabase dashboard; see DEPLOYMENT.md.
