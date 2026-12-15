# CampCart: implementation report

15 December 2026. Covers every phase of the master spec. **CampCart is not production-ready yet.** The code is complete and tested locally, but nothing is deployed, and the API, admin portal and mobile app have not yet run against the live Supabase project.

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
| Payment | Pay on collection; online on hold | Gateways need a PAN for live mode (your instruction: hold payments). |
| Commission | 5% of subtotal, admin-configurable, snapshotted per order | Default; change in Admin → Settings. |
| Moderation | Admin approves every seller (college ID) and every product | Spec: "Do not automatically approve sellers". |
| Buyer + seller apps | One Expo app; seller screens unlock after approval | Students are usually both. |
| Supabase project | New dedicated `campcart` (Mumbai) | Neither existing project was CampCart. |

## Test results (run 15 Dec 2026)

| Suite | Result |
|---|---|
| Backend pytest (API, rules, security, RLS) | **68 passed, 0 failed** |
| Admin Playwright (real Chrome → real API → seeded DB) | **13 passed, 0 failed** |
| Mobile Jest | **27 passed, 0 failed** |
| Mobile `tsc --noEmit` with typed routes | 0 errors |
| Mobile Android production bundle (`expo export`) | built (Hermes bytecode) |
| Admin production build (`tsc -b && vite build`) | built |
| Supabase security advisor (live project) | **0 issues** |
| Mutation check (state machine, ownership, stock lock deliberately broken) | suite failed as expected → tests are meaningful |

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
| Registration (name, email, mobile, password + confirm, terms) | VERIFIED IN SOURCE (mobile); trigger creating profile + buyer role VERIFIED BY TEST |
| Email verification | REQUIRES LIVE ENVIRONMENT (Supabase setting) |
| Login / logout / session expiry handling | VERIFIED BY TEST (admin Playwright; API expired-token test); mobile VERIFIED IN SOURCE + rendered once on web |
| Password reset (admin + mobile deep link) | REQUIRES LIVE ENVIRONMENT |
| Google login | BLOCKED: needs a Google Cloud OAuth client (optional) |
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
| Checkout with server prices, multi-seller split, idempotency, no overselling | VERIFIED BY TEST |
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
| Online payments (order creation, signature/webhook verification, refunds, reconciliation) | BLOCKED: on hold by your decision; isolated interface in `services/payments.py`; checkout refuses `online` with 503 |
| In-app notifications for buyers, sellers, admins | VERIFIED BY TEST |
| Push notifications | REQUIRES LIVE ENVIRONMENT (needs `eas init` project id + device); token registration implemented |
| Structured JSON logs, request ids, security headers, health check | VERIFIED BY TEST |
| Rate limiting | VERIFIED BY TEST |
| Render / Vercel / EAS configuration | VERIFIED IN SOURCE; not deployed |

## Remaining work

1. **You:** create the GitHub repo; set the DB password in Render; sign up and tell me your email (I'll grant admin); Expo account for builds.
2. **Run against live Supabase:** deploy API to Render, run the smoke test in DEPLOYMENT.md (covers uploads, signed URLs, email confirm, password reset).
3. **Online payments:** implement the Cashfree sandbox adapter when you're ready.
4. **Mobile UI tests on a device** (none automated yet).
5. **Nice to have:** Google login; Redis-backed rate limiter if you run more than one API instance; Supabase Pro for point-in-time recovery.
