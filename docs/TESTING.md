# Testing

| Suite | Tool | Count | Runs against | Command |
|---|---|---|---|---|
| Backend API + business rules | pytest | 68 | Fresh Postgres 16 built from the real migrations | `cd backend && pytest -q` |
| Database RLS (part of the above) | pytest + psycopg | 8 | Same, queried as `anon` / `authenticated` roles | `pytest tests/test_rls.py` |
| Admin portal end-to-end | Playwright (Chrome) | 13 | Production build → real FastAPI → seeded local Postgres | `cd admin && npm run test:e2e` |
| Mobile logic | Jest (jest-expo) | 27 | Node | `cd mobile && npm test` |
| Mobile static checks | tsc + typed routes, Metro bundle | — | — | `npx tsc --noEmit`, `npx expo export --platform android` |

**Last run (15 Dec 2026): 68/68 backend, 13/13 browser, 27/27 mobile. All passed. Nothing is reported as passing unless it was run.**

## Setup

Backend tests need a local Postgres. The harness creates and drops its own database (`campcart_pytest`); point it elsewhere with `TEST_PG_ADMIN_URL`:

```bash
# Postgres 16 on a non-default port, socket in /tmp
initdb -D /tmp/pgdata -A trust -U postgres
pg_ctl -D /tmp/pgdata -o "-p 5433 -k /tmp" start
cd backend && pip install -r requirements-dev.txt && pytest -q
```

`supabase/tests/supabase_stub.sql` recreates just enough of Supabase (`auth.users`, `auth.uid()`, the `anon`/`authenticated` roles) for the real migrations to run. It is never applied to a real project.

E2E: `admin/scripts/run-e2e.sh` seeds `campcart_e2e` with records labelled `[E2E]`, starts the API on :8001 and the built portal on :4173, then runs Playwright. Only Supabase Auth's HTTP endpoint is stubbed (returning a correctly signed token); all other traffic is real. If Playwright can't download its browser, set `PW_CHROME_PATH=/usr/bin/google-chrome`.

## What is covered

- **Journeys:** buyer (browse → search → cart → checkout → track → cancel/complete → review), seller (apply → approval → list → submit → approval → accept → ready → complete → earnings → payout), admin (login → dashboard → approve seller → reject/approve product → cancel order → disputes → reports/CSV → settings).
- **Error cases:** invalid input, unauthorized and cross-user requests, expired/forged tokens, empty cart, duplicate checkout, duplicate complaint, duplicate category, out-of-stock, concurrent checkout, invalid status transitions, online payment not configured, rate limiting.
- **Mutation check:** deliberately breaking the order state machine, buyer/seller ownership checks and stock locking made the suite fail (the DB constraint still stopped overselling, as designed).

## Not yet covered

- Mobile screens are typechecked, bundled and rendered once in Chrome via Expo's web target (login, home, product verified visually); there are no automated UI tests on a device or emulator.
- Nothing has run against the **live** Supabase project yet (this environment can't reach it). Run the smoke test in DEPLOYMENT.md after deploying.
- Push notification delivery (needs an EAS project and a device).
