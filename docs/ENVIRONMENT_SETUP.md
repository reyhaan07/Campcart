# Local development setup

Prerequisites: Python 3.12+, Node 20+, a phone with **Expo Go** (or an Android emulator), access to the Supabase project `campcart`.

## 1. Environment variables

| Variable | Where | Secret? | Value |
|---|---|---|---|
| `DATABASE_URL` | backend | **yes** | Supabase → Connect → Session pooler URI (contains the DB password) |
| `SUPABASE_URL` | backend | no | `https://ptzjfymlhixeizixruvn.supabase.co` |
| `SUPABASE_JWT_SECRET` | backend | **yes** | Only if the project uses the legacy HS256 JWT secret (Project Settings → API). Leave empty for asymmetric signing keys (verified via JWKS). |
| `CORS_ORIGINS` | backend | no | Comma-separated admin URLs, e.g. `http://localhost:5173` |
| `ENVIRONMENT` | backend | no | `development` / `production` (production hides `/docs`) |
| `RATE_LIMIT_PER_MINUTE` | backend | no | default `120` |
| `VITE_SUPABASE_URL` | admin | no | project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | admin | no | `sb_publishable_…` (Project Settings → API Keys) |
| `VITE_API_URL` | admin | no | `http://localhost:8000` or the Render URL |
| `EXPO_PUBLIC_SUPABASE_URL` | mobile | no | project URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | mobile | no | same publishable key |
| `EXPO_PUBLIC_API_URL` | mobile | no | your computer's LAN IP, e.g. `http://192.168.1.10:8000` (a phone can't reach `localhost`) |

Never put the service-role key or DB password in `admin/` or `mobile/`: anything prefixed `VITE_` or `EXPO_PUBLIC_` is shipped to users.

## 2. Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env                                     # fill DATABASE_URL (+ SUPABASE_JWT_SECRET if legacy)
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
# http://localhost:8000/health  ·  http://localhost:8000/docs
```

## 3. Admin portal

```bash
cd admin
npm install
cp .env.example .env.local                               # publishable key + API URL
npm run dev                                              # http://localhost:5173
```

## 4. Mobile app

```bash
cd mobile
npm install
cp .env.example .env                                     # set EXPO_PUBLIC_API_URL to your LAN IP
npx expo start                                           # scan the QR code with Expo Go
```

## 5. First admin

1. Sign up in the mobile app (or Supabase dashboard → Authentication → Add user).
2. Run once in the Supabase SQL editor:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from auth.users where email = 'you@example.com';
   ```
3. Log in to the admin portal and create categories (sellers need at least one to list products).

## 6. Test data

Never seed the real project. For local work, `python backend/scripts/e2e_seed.py` builds a throwaway local database with `[E2E]`-labelled records.

## Google sign-in (admin portal and mobile app)

Both apps use the same Supabase Google provider (Supabase → Authentication → Sign In / Providers → Google), backed by one Google Cloud **Web application** OAuth client whose authorised redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`.

Supabase → Authentication → URL Configuration → Redirect URLs must include:

| Entry | Used by |
|---|---|
| `https://campcart-admin.vercel.app/**` | admin portal |
| `https://gctcampcart.qzz.io/**`, `https://admin.gctcampcart.qzz.io/**` | website and admin portal on the custom domain |
| `campcart://**` | installed mobile app (development build / APK) |
| `exp://**` | only while testing in Expo Go |

The mobile app opens Google in an in-app browser (`expo-web-browser`), receives the PKCE code on `campcart://auth/callback`, and exchanges it for a session. A first-time Google user is sent to **Complete profile** (phone number + terms) before using the app.
