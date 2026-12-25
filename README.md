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
| Buyers & sellers (website) | **https://campcart.dpdns.org** | Same app as the phone app; works in phone and laptop browsers. The old address https://campcart-app.vercel.app still works |
| Buyers & sellers (Android app) | [Latest APK](https://expo.dev/artifacts/eas/cqqPQi04oh8oCfQmsBsLbrXEFCHASMKtC_6KKWaPRl4.apk) (23 Dec) · [all builds](https://expo.dev/accounts/reyhaanss-team/projects/campcart/builds) | APK download links expire after ~2 weeks; newer builds appear on the builds page |
| Admin portal | **https://admin.campcart.dpdns.org** | Admin accounts only (Google sign-in). The old address https://campcart-admin.vercel.app still works |
| Public pages | [How it works](https://campcart.dpdns.org/help) · [Privacy Policy](https://campcart.dpdns.org/privacy) · [Terms](https://campcart.dpdns.org/terms) · [Delete account](https://campcart.dpdns.org/delete-account) | Plain pages, no sign-in. Text lives in `mobile/src/content/legal.json`; the app's Legal screen shows the same text |
| API | https://campcart-api.onrender.com ([health check](https://campcart-api.onrender.com/health)) | Free plan sleeps after 15 idle minutes; a GitHub Action keeps it awake 08:00–22:00 IST (see `.github/workflows/keep-awake.yml`) |

**Domain:** `campcart.dpdns.org` is a free name from [DigitalPlat FreeDomain](https://domain.digitalplat.org) (one free name per account; expires 25 Dec 2027 and is renewed for free from their dashboard in the last 120 days; no uptime promise). Its nameservers are `ns1.vercel-dns.com` / `ns2.vercel-dns.com`, so every DNS record lives in Vercel → Domains → campcart.dpdns.org. See `docs/DEPLOYMENT.md`.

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
- [Manual steps](docs/MANUAL_STEPS.md): the few things that need your accounts (APK test, categories, Firebase push)
- [Backups](docs/BACKUPS.md): nightly encrypted database backup, how to turn it on and restore
- [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE_SCHEMA.md) · [API reference](docs/API_DOCUMENTATION.md)
- [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md) · [Environment setup](docs/ENVIRONMENT_SETUP.md)

## Status

Live: the API, admin portal, buyer/seller website and Android APK above run against the live Supabase project, and Google sign-in is published for any Google account. Still open:

- **Sign-up and password-reset emails**: need a custom SMTP sender in Supabase; the built-in one only emails the Supabase team
- **Phone push notifications**: need Firebase set up (the app only shows updates in the notification bell until then)
- **Backups**: the workflow is in place but stays off until its two secrets are added ([Backups](docs/BACKUPS.md))
- **Free hosting**: the API still sleeps outside 08:00–22:00 IST; Supabase's leaked-password check needs the paid Pro plan

See the [implementation report](docs/IMPLEMENTATION_REPORT.md) and [manual steps](docs/MANUAL_STEPS.md) for details.
