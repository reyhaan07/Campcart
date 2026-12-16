# CampCart: implementation report

Updated 16 December 2026. This report covers every phase of the master spec. **CampCart is deployed but not production-ready yet.**
- **Deployed:** the API (Render), the admin portal (Vercel) and the database (Supabase) are live. An Android APK is built.
- **Not yet done:** UPI payments need CampCart's UPI ID set in Admin → Settings, push notifications need Firebase, and the app hasn't been tested end to end on a phone. Free-tier hosting also sleeps when idle.

## Status labels

- **VERIFIED BY TEST**: an automated test that was actually run and passed exercises it.
- **VERIFIED IN SOURCE**: implemented and reviewed; typechecks/builds; no automated test drives it end to end.
- **REQUIRES LIVE ENVIRONMENT**: implemented, but can only be proven against real Supabase/Render/device.
- **NOT VERIFIED**: implemented, but no check could run here.
- **BLOCKED**: not done, waiting on a decision or account.

## Decisions made

| Decision | Choice | Reason |
|---|---|---|
| Fulfilment | Campus pickup | "CampCart" is a campus marketplace; no addresses or couriers needed. |
| Payment | Cash to the seller at pickup, or UPI to CampCart after the seller accepts (admin confirms the UTR). Razorpay was built, then removed at your request. | Your workflow: the admin collects UPI payments and commission. No gateway or KYC needed. |
| Commission | 5% of subtotal, admin-configurable, snapshotted per order | Default; change in Admin → Settings. |
| Moderation | Admin approves every seller (college ID) and every product | Spec: "Do not automatically approve sellers". |
| Buyer + seller apps | One Expo app; seller screens unlock after approval | Students are usually both. |
| Supabase project | New dedicated `campcart` (Mumbai) | Neither existing project was CampCart. |

## Test results (run 16 Dec 2026)

| Suite | Result |
|---|---|
| Backend pytest (API, rules, security, RLS, UPI payments) | **75 passed, 0 failed** |
| Admin Playwright (real Chrome → real API → seeded DB) | **22 passed, 0 failed** (2 opt-in screenshot specs skipped) |
| Mobile Jest (logic + screen tests) | **57 passed, 0 failed** |
| Mobile ESLint / `tsc --noEmit` with typed routes | 0 warnings / 0 errors |
| Mobile Android APK (EAS Build, `preview`) | built: build `145f2bf3` |
| Mobile Android production bundle (`expo export`) | built (Hermes bytecode) |
| Admin production build (`tsc -b && vite build`) | built |
| Supabase security advisor (live project) | **0 issues** |
| Mutation checks (state machine, ownership, stock lock, checkout idempotency, phone cleaning deliberately broken) | the suites failed, as they should |

## Features

### Database & security
| Feature | Status |
|---|---|
| 25-table schema with PKs, FKs, constraints, indexes, timestamps | VERIFIED BY TEST (migrations build the test DB) + applied to live project |
| RLS on every table, no client writes, per-role reads | VERIFIED BY TEST (`test_rls.py`, 8 tests) + live advisor clean |
| Storage buckets + folder-ownership policies | REQUIRES LIVE ENVIRONMENT (applied live; no local storage server) |
| Migrations documented, additive, applied | VERIFIED IN SOURCE (4 applied via Supabase) |

### Authentication & roles
| Feature | Status |
|---|---|
| Registration (name, email, mobile, password + confirm, terms) | VERIFIED IN SOURCE (mobile); trigger creating profile + buyer role VERIFIED BY TEST; live sign-ups seen creating buyer-only accounts |
| Email verification | REQUIRES LIVE ENVIRONMENT (Supabase setting) |
| Login / logout / session expiry handling | VERIFIED BY TEST (admin Playwright, mobile login screen test, API expired-token test); admin login used live |
| Password reset (admin + mobile deep link) | REQUIRES LIVE ENVIRONMENT |
| Google login: admin portal | VERIFIED BY TEST (Playwright with stubbed OAuth) + used live; non-admins refused |
| Google login: mobile | VERIFIED BY TEST (redirect handling); Google sign-ins reach Supabase live; return to the app REQUIRES LIVE ENVIRONMENT (APK on a phone). In Expo Go the return step hangs (it is handed the `campcart://` address), so test with the APK. |
| Complete-profile step for Google accounts (phone + terms, name prefilled from Google) | VERIFIED BY TEST (screen test) |
| Backend JWT verification (HS256 + JWKS), RBAC from DB | VERIFIED BY TEST (15 auth tests) |
| Secure token storage on device (Keychain/Keystore) | VERIFIED IN SOURCE |

### Buyer
| Feature | Status |
|---|---|
| Home: featured, recent, recommended, popular, offers, categories | VERIFIED BY TEST (API) + rendered in browser |
| Browse / search / filter / sort / paginate | VERIFIED BY TEST (API); UI VERIFIED IN SOURCE |
| Product details, seller info, reviews, availability | VERIFIED BY TEST (API) + rendered in browser |
| Cart: add/remove/quantity, stock & availability validation, persistence | VERIFIED BY TEST |
| Wishlist incl. unavailable items | VERIFIED BY TEST |
| Checkout with server prices, multi-seller split, idempotency, no overselling | VERIFIED BY TEST (API + mobile checkout screen) |
| Order history, tracking timeline, cancel eligible orders | VERIFIED BY TEST (API); UI VERIFIED IN SOURCE |
| Reviews after completion | VERIFIED BY TEST |
| Report problem / product / user, follow-up messages | VERIFIED BY TEST |
| Profile edit, avatar upload, change password | VERIFIED IN SOURCE (upload REQUIRES LIVE ENVIRONMENT) |

### Seller
| Feature | Status |
|---|---|
| Application with college ID upload, re-apply after rejection | VERIFIED BY TEST (API); upload REQUIRES LIVE ENVIRONMENT |
| Dashboard with real counts and earnings | VERIFIED BY TEST |
| Product create / edit / photos / attributes / draft / submit / deactivate | VERIFIED BY TEST (API); photo upload REQUIRES LIVE ENVIRONMENT |
| Approval workflow Draft → Submitted → Under review → Approved/Rejected, history, reasons, corrections | VERIFIED BY TEST + Playwright |
| Order management: accept/reject/ready/complete with payment confirmation | VERIFIED BY TEST |
| Earnings: gross, commission, refunds, net, payouts, history; payout requests capped at balance | VERIFIED BY TEST |
| Reply to complaints | VERIFIED BY TEST |

### Admin portal
| Feature | Status |
|---|---|
| Dashboard metrics from DB + charts | VERIFIED BY TEST (API numbers) + Playwright |
| Users: search, filter, profile, orders, transactions, suspend/reactivate, history | VERIFIED BY TEST + Playwright |
| Sellers: applications, docs via signed URLs, approve/reject/suspend/reactivate | VERIFIED BY TEST + Playwright (signed URLs REQUIRE LIVE ENVIRONMENT) |
| Products: review queue, approve/reject/suspend/feature, history, reports | VERIFIED BY TEST + Playwright |
| Categories: create/edit/activate, duplicate prevention | VERIFIED BY TEST + Playwright |
| Orders: search/filter/detail/cancel with valid transitions only | VERIFIED BY TEST + Playwright |
| Finance: transactions, payouts with bank/UPI reference | VERIFIED BY TEST |
| Disputes: assign, internal notes, public replies, resolve/reject | VERIFIED BY TEST |
| Reports (8 types, day/week/month) + CSV export (formula-safe, logged) | VERIFIED BY TEST + Playwright |
| Activity log of every sensitive action | VERIFIED BY TEST + Playwright |
| Commission setting | VERIFIED BY TEST + Playwright |

### Payments, notifications, ops
| Feature | Status |
|---|---|
| Pay on collection recorded as verified payment at completion | VERIFIED BY TEST |
| Pay CampCart by UPI: QR + UPI link after acceptance, UTR + optional screenshot, admin approve/reject, single-use UTR | VERIFIED BY TEST (7 backend tests, mutation-checked; 3 mobile card tests; 2 Playwright) |
| Seller running balance (UPI earnings vs. cash commission) and admin-recorded settlements | VERIFIED BY TEST (backend + Playwright) |
| Admin notification panel: bell with unread count, every order step, payments to check, cash reports, refunds | VERIFIED BY TEST (backend + Playwright) |
| Refunds for cancelled UPI orders: refund task for the admin, recorded with the UPI reference; buyer notified | VERIFIED BY TEST |
| In-app notifications for buyers, sellers, admins | VERIFIED BY TEST |
| Push notifications | BLOCKED: needs Firebase Cloud Messaging (steps in DEPLOYMENT.md). The EAS project id is set; token registration is implemented and fails quietly until FCM is configured |
| Structured JSON logs, request ids, security headers, health check | VERIFIED BY TEST |
| Rate limiting | VERIFIED BY TEST |
| Render / Vercel / EAS configuration | Deployed: API `/health` ok, admin portal live, Android APK built |

## Remaining work

**Needs you (see MANUAL_STEPS.md):**
1. Install the APK and run the phone smoke test, including Google sign-in.
2. Add categories in the admin portal.
3. Publish the Google OAuth app so any Gmail account can sign in.
4. Set up Firebase for push notifications.

**Decisions or accounts:**
5. Set CampCart's UPI ID in Admin → Settings (MANUAL_STEPS.md §5).
6. Paid hosting: Render to remove cold starts, Supabase Pro for point-in-time recovery and no auto-pause.
7. Play Store (Google Play developer account) and iOS (Apple Developer account).

**Engineering, later:**
8. Device UI tests (e.g. Maestro on EAS).
9. A Redis-backed rate limiter if more than one API instance runs.
10. Find out why Expo Go is handed the `campcart://` return address (affects development only).
