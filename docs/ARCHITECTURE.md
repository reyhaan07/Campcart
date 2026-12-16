# Architecture

```
 ┌──────────────────────┐      ┌──────────────────────┐
 │  Mobile app (Expo)   │      │ Admin portal (Vite)  │
 │  buyers + sellers    │      │ administrators       │
 └───┬───────────┬──────┘      └────┬────────────┬────┘
     │ login,    │ all business     │ login,     │ all business
     │ uploads   │ calls (JWT)      │ signed URLs│ calls (JWT)
     ▼           ▼                  ▼            ▼
 ┌──────────┐  ┌────────────────────────────────────────┐
 │ Supabase │  │          FastAPI backend (Render)      │
 │ Auth +   │  │ verify JWT → load roles from DB →      │
 │ Storage  │  │ validate → business rules → audit log  │
 └────┬─────┘  └──────────────────┬─────────────────────┘
      │                           │ SQL (bound parameters)
      ▼                           ▼
 ┌──────────────────────────────────────────────────────┐
 │        Supabase PostgreSQL  (RLS on every table)     │
 └──────────────────────────────────────────────────────┘
```

## Who does what

| Concern | Where it happens | Why |
|---|---|---|
| Sign-up, login, password reset, sessions | Supabase Auth, called directly by the apps | Battle-tested; tokens refresh automatically. |
| Profile + buyer role creation | Postgres trigger `handle_new_user` | Runs even if the app crashes after sign-up; the role is never taken from the client. |
| File uploads (photos, ID cards, evidence) | Apps upload directly to Supabase Storage into `<user-id>/…` | No large files through the API; storage policies enforce the folder. |
| Linking an upload to a record | Backend, after checking the path is in the caller's folder and exists in `storage.objects` | A client can't attach someone else's file. |
| Every business write (cart, checkout, orders, listings, moderation, payouts, complaints) | FastAPI | One place for authorization, validation, prices, stock, state machines and audit logs. |
| Reads | FastAPI (apps), plus RLS-protected direct reads as a safety net | The publishable key can only read public catalogue data and the caller's own rows. |

## Key design decisions

- **Server is the source of truth for money.** Prices come from `products` at checkout; commission is computed in integer paise (`floor(subtotal × bps / 10000)`), rounded in the seller's favour, and snapshotted on the order with the rate used.
- **One order per seller.** A cart with items from three sellers becomes three orders sharing a `checkout_id`, because each is collected from a different place and progresses independently.
- **Idempotent checkout.** The app sends a per-screen `idempotency_key`; a retry returns the same orders instead of creating new ones.
- **No overselling.** Checkout locks the product rows (`SELECT … FOR UPDATE`, in id order to avoid deadlocks), decrements with `stock >= qty` guarded updates, and the `stock >= 0` constraint is the last line of defence. Tested with 6 concurrent buyers for 3 units.
- **Explicit state machines.** Order and product transitions are whitelisted per role in code (`services/orders.py`, admin/seller product actions); the API never accepts a free-form status.
- **Campus pickup model.** Statuses: Pending → Confirmed → Ready for collection → Completed, or Cancelled. Payment is "pay on collection": the seller confirms receipt when completing, which records a verified `cash_on_collection` payment.
- **Payments without a gateway.** Buyers pay either the seller in cash, or CampCart's UPI ID after the seller accepts. UPI to a personal ID can't be verified by software, so an admin confirms every UTR. Money between CampCart and each seller is one running balance (UPI earnings owed to the seller minus commission owed on cash sales), settled by recorded transfers (`services/payments.py`).

## Repository layout

```
CampCart/
├── backend/            FastAPI app
│   ├── app/api/        routers: catalog, me, cart, orders, seller, complaints, admin
│   ├── app/core/       config, db, security (JWT + RBAC), errors, middleware (logging, rate limit, headers)
│   ├── app/services/   order state machine, payments interface, shared helpers (audit, notifications, money)
│   ├── app/schemas/    request validation (pydantic, extra fields forbidden)
│   ├── tests/          pytest suite (68 tests) incl. RLS tests
│   └── scripts/        e2e_seed.py (local test database only)
├── admin/              React + Vite + Tailwind admin portal, Playwright tests
├── mobile/             Expo (SDK 58) app: buyer + seller in one app, Expo Router in src/app
├── supabase/
│   ├── migrations/     SQL migrations (applied to project ptzjfymlhixeizixruvn)
│   └── tests/          supabase_stub.sql: minimal auth schema so migrations run on plain Postgres in tests
├── docs/               this documentation
└── render.yaml         Render blueprint for the API
```

The spec suggested separate buyer and seller apps; they share one Expo app because a student is often both, and seller screens only appear after an admin approves the seller.
