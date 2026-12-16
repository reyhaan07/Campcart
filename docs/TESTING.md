# Testing

| Suite | Tool | Count | Runs against | Command |
|---|---|---|---|---|
| Backend API + business rules + UPI payments | pytest | 75 | Fresh Postgres 16 built from the real migrations | `cd backend && pytest -q` |
| Database RLS (part of the above) | pytest + psycopg | 8 | Same DB, queried as the `anon` / `authenticated` roles | `pytest tests/test_rls.py` |
| Admin portal end-to-end | Playwright (Chrome) | 22 (+2 opt-in) | Production build → real FastAPI → seeded local Postgres | `cd admin && npm run test:e2e` |
| Mobile logic + screens | Jest (jest-expo) + React Native Testing Library | 57 | Node | `cd mobile && npm test` |
| Mobile static checks | ESLint (0 warnings), tsc + typed routes, Metro Android bundle | — | — | `npx eslint src`, `npx tsc --noEmit`, `npx expo export --platform android` |

**Last run: 16 Dec 2026.** Results: 75/75 backend, 22/22 browser, 57/57 mobile. All passed. A suite is only reported as passing if it was actually run.

The two opt-in Playwright specs (`screenshots.spec.ts`, `mobile-web.spec.ts`) produce screenshots and only run when their env flag is set.

## Setup

Backend tests need a local Postgres. The harness creates and drops its own database (`campcart_pytest`); point it elsewhere with `TEST_PG_ADMIN_URL`:

```bash
# Postgres 16 on a non-default port, socket in /tmp
initdb -D /tmp/pgdata -A trust -U postgres
pg_ctl -D /tmp/pgdata -o "-p 5433 -k /tmp" start
cd backend && pip install -r requirements-dev.txt && pytest -q
```

`supabase/tests/supabase_stub.sql` recreates just enough of Supabase (`auth.users`, `auth.uid()`, the `anon`/`authenticated` roles) for the real migrations to run. It is never applied to a real project.

**Admin E2E:** `admin/scripts/run-e2e.sh` does the setup:
- seeds `campcart_e2e` with records labelled `[E2E]`;
- starts the API on :8001 and the built portal on :4173;
- runs Playwright.

Only Supabase Auth's HTTP endpoints are stubbed, returning correctly signed tokens; all other traffic is real. If Playwright can't download its browser, set `PW_CHROME_PATH=/usr/bin/google-chrome`.

**Mobile screen tests** (`mobile/src/__tests__/screens`) render real screens, with mocks for the router, API client, auth context and Supabase; the shared mocks are in `src/testing/screenMocks.ts`. Icons are stubbed because they need native fonts. React Native Testing Library 14's `render` and `fireEvent` are async, so tests must `await` them.

## What is covered

- **Journeys:**
  - buyer: browse → search → cart → checkout → track → cancel/complete → review;
  - seller: apply → approval → list → submit → approval → accept → ready → complete → earnings → payout;
  - admin: login (email + Google) → dashboard → approve seller → reject/approve product → cancel order → disputes → reports/CSV → settings.
- **Mobile screens:**
  - login: validation, email normalisation, friendly errors, Google failure and cancel;
  - complete-profile: Google name prefill, validation, saved payload;
  - checkout: totals, pay-on-collection request, the same idempotency key on retry, multi-seller notice, out-of-stock block, consent required.
- **Mobile logic:** OAuth redirect handling (code, tokens, errors), WebCrypto polyfill, formatting helpers.
- **Error cases:**
  - bad requests: invalid input, empty cart, invalid status transitions;
  - payments: paying someone else's order or a cash order;
  - access: unauthorized and cross-user requests, expired or forged tokens;
  - duplicates: duplicate checkout, duplicate complaint, duplicate category;
  - stock: out-of-stock, concurrent checkout;
  - other: UPI not configured, rate limiting.
- **UPI to CampCart:**
  - pay only after the seller accepts; QR + UPI link with the exact amount and order number;
  - 12-digit UTR, used once, one pending report at a time; proof only from the buyer's own folder;
  - admin approve / reject (a reason is required), and the buyer can resubmit;
  - the seller can't complete before payment;
  - refund task on cancel, recorded with a reference; late approval of a cancelled order creates a refund.
- **Seller balance:** cash sale → commission owed; UPI sale → share owed to the seller; settlements in both directions; sellers can't record them.
- **Admin notifications:** every order step, UPI checks, cash reports, refunds. The portal bell, panel and page are tested in Playwright.
- **Mutation checks:** I deliberately broke code to make sure the tests notice:
  - UPI payments: allowing a reused UTR, paying before acceptance, rejecting without a reason, no refund on cancel, completing without payment, a balance that ignores settlements, or a proof in another user's folder: each made a test fail;
  - the order state machine, buyer/seller ownership checks and stock locking: the backend suite failed;
  - the checkout idempotency key and phone-number cleaning: the mobile screen tests failed.

## Not yet covered

- **Real device runs.** No automated UI tests run on a device or emulator. The Android APK is built and being tested by hand.
- **Live Supabase from tests.** This environment can't reach it. Live behaviour was checked by hand: admin sign-in by email and Google, Google sign-ups creating buyer-only accounts, the Render health check.
- **Push notification delivery.** This needs Firebase Cloud Messaging set up first (see DEPLOYMENT.md).

## Dependency audit (16 Dec 2026)

- **Backend:** `pip-audit` found no known vulnerabilities.
- **Admin:** `npm audit` found 0 issues.
- **Mobile runtime dependencies:** 3 moderate advisories, all in `minimatch` through `@expo/fingerprint`. That is a build-time tool, so the issue doesn't ship in the app. npm's suggested "fix" is downgrading Expo to SDK 52, so it's left until Expo ships an update.
- **Mobile including dev tools:** 22 moderate advisories, all in the test and lint toolchain.
