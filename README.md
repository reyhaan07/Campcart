# CampCart

A campus marketplace: students buy and sell books, calculators, notes and gear, and collect them in person on campus.

| Part | Stack | Folder |
|---|---|---|
| Mobile app (buyers **and** sellers) | Expo SDK 58, React Native, TypeScript, Expo Router | `mobile/` |
| Admin portal | React 19, Vite, TypeScript, Tailwind 4, Recharts | `admin/` |
| API | Python, FastAPI, SQLAlchemy Core, Pydantic | `backend/` |
| Database, auth, files | Supabase Postgres + Auth + Storage, RLS on every table | `supabase/` |
| Hosting | Render (API), Vercel (admin), Expo EAS (mobile) | `render.yaml`, `admin/vercel.json`, `mobile/eas.json` |

**Business model:** campus pickup, pay cash to the seller or UPI to CampCart (admin-confirmed), 5% platform commission (admin-configurable), admin approval for every seller and every product. Online payments are designed in but switched off until a gateway (Cashfree recommended) is configured.

## Quick start

```bash
# API
cd backend && pip install -r requirements-dev.txt && cp .env.example .env   # add DATABASE_URL
uvicorn app.main:app --reload --host 0.0.0.0

# Admin
cd admin && npm install && cp .env.example .env.local && npm run dev

# Mobile
cd mobile && npm install && cp .env.example .env && npx expo start
```

Full instructions: [docs/ENVIRONMENT_SETUP.md](docs/ENVIRONMENT_SETUP.md).

## Tests

```bash
cd backend && pytest -q          # 68 tests: API, business rules, security, RLS
cd admin && npm run test:e2e     # 13 browser tests against the real API
cd mobile && npm test            # 27 unit tests; plus npx tsc --noEmit
```

## Documentation

- [Implementation report](docs/IMPLEMENTATION_REPORT.md): what's done, how each feature was verified, what's left
- [Manual steps](docs/MANUAL_STEPS.md): the few things that need your accounts (APK test, categories, Google publish, Firebase push)
- [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE_SCHEMA.md) · [API reference](docs/API_DOCUMENTATION.md)
- [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md) · [Environment setup](docs/ENVIRONMENT_SETUP.md)

## Status

Not production-ready yet: nothing is deployed, the API hasn't run against the live database, and the mobile app hasn't run on a phone. See the report for the exact list.
