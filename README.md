# CampCart

A campus marketplace: students buy and sell books, calculators, notes and gear, and collect them in person on campus.

| Part | Stack | Folder |
|---|---|---|
| Buyer & seller app (Android + website) | Expo SDK 58, React Native (+ react-native-web), TypeScript, Expo Router | `mobile/` |
| Admin portal | React 19, Vite, TypeScript, Tailwind 4, Recharts | `admin/` |
| API | Python, FastAPI, SQLAlchemy Core, Pydantic | `backend/` |
| Database, auth, files | Supabase Postgres + Auth + Storage, RLS on every table | `supabase/` |
| Hosting | Render (API), Vercel (admin portal + buyer/seller website), Expo EAS (Android app) | `render.yaml`, `admin/vercel.json`, `mobile/vercel.json`, `mobile/eas.json` |

**Business model:** campus pickup, pay cash to the seller or UPI to CampCart (admin-confirmed), 5% platform commission (admin-configurable), admin approval for every seller and every product.

## Live links

| Who | Link | Notes |
|---|---|---|
| Buyers & sellers (website) | **https://campcart-app.vercel.app** | Same app as the phone app; works in phone and laptop browsers |
| Buyers & sellers (Android app) | [Latest APK](https://expo.dev/artifacts/eas/AzFf9NOF3TzsABFENe49ImzjhZY9chI5_whjThef354.apk) · [all builds](https://expo.dev/accounts/reyhaanss-team/projects/campcart/builds) | APK download links expire after ~2 weeks; newer builds appear on the builds page |
| Admin portal | **https://campcart-admin.vercel.app** | Admin accounts only (Google sign-in) |
| Public pages | [How it works](https://campcart-app.vercel.app/help) · [Privacy Policy](https://campcart-app.vercel.app/privacy) · [Terms](https://campcart-app.vercel.app/terms) · [Delete account](https://campcart-app.vercel.app/delete-account) | Plain pages, no sign-in. Text lives in `mobile/src/content/legal.json`; the app's Legal screen shows the same text |
| API | https://campcart-api.onrender.com ([health check](https://campcart-api.onrender.com/health)) | Free plan: the first request after 15 idle minutes takes about a minute |

Globe coastlines in the app background: sampled from NASA Visible Earth (Blue Marble land mask), public domain.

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
cd backend && pytest -q          # 91 tests: API, business rules, payments, security, RLS
cd admin && npm run test:e2e     # 24 browser tests against the real API
cd mobile && npm test            # 78 unit/screen tests; plus npx tsc --noEmit
cd backend && python scripts/simulate.py   # ~1,600 simulated users, ~100k requests, then 27 business-rule checks
```

The simulation builds its own throwaway local database (`campcart_sim`); never point it at production.

## Documentation

- [Implementation report](docs/IMPLEMENTATION_REPORT.md): what's done, how each feature was verified, what's left
- [Manual steps](docs/MANUAL_STEPS.md): the few things that need your accounts (APK test, categories, Google publish, Firebase push)
- [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE_SCHEMA.md) · [API reference](docs/API_DOCUMENTATION.md)
- [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md) · [Environment setup](docs/ENVIRONMENT_SETUP.md)

## Status

Deployed and in testing: the API, admin portal, buyer/seller website and Android APK above all run against the live Supabase project. Not production-ready yet. Still open: push notifications (Firebase), publishing the Google sign-in app beyond test users, and the free hosting plans (the API sleeps when idle). See the [implementation report](docs/IMPLEMENTATION_REPORT.md) and [manual steps](docs/MANUAL_STEPS.md) for the exact list.
