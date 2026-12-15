# Deployment

Nothing here has been deployed yet. Each step needs your go-ahead (and some need your accounts).

## 0. Before you start

- Push the repo to GitHub (Render and Vercel deploy from it).
- Supabase → **Authentication → Providers → Email**: keep "Confirm email" on.
- Supabase → **Authentication → URL Configuration**: add redirect URLs `campcart://**` (mobile) and `https://<admin-domain>/reset-password` (admin).
- Supabase → **Authentication → Policies**: minimum password length 8 and leaked-password protection if available on your plan.

## 1. Database (Supabase): done

All 4 migrations are applied to `campcart` (`ptzjfymlhixeizixruvn`) and the security advisor reports 0 issues. For a fresh project, apply `supabase/migrations/*.sql` in filename order.

## 2. Backend (Render)

1. Render → New → **Blueprint** → pick the repo. `render.yaml` creates `campcart-api` (Singapore, free plan).
2. Fill the `sync: false` variables when prompted:
   - `DATABASE_URL`: Supabase → **Connect** → *Session pooler* URI, with your DB password.
   - `SUPABASE_JWT_SECRET`: only if Supabase → Project Settings → JWT Keys shows a legacy HS256 secret in use.
   - `CORS_ORIGINS`: your admin URL from step 3 (update after Vercel gives you one).
3. Check `https://campcart-api.onrender.com/health` → `{"status":"ok","database":"ok"}`.

The free plan sleeps after 15 minutes idle, so the first request then takes ~30–60 s. Upgrade to a paid instance for real users.

## 3. Admin portal (Vercel)

1. Vercel → Add New Project → repo → **Root Directory `admin`** (framework auto-detected as Vite).
2. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_URL=https://campcart-api.onrender.com`.
3. Deploy. `vercel.json` adds SPA routing and security headers.
4. Put the Vercel URL into Render's `CORS_ORIGINS` and Supabase's redirect URLs.

## 4. Mobile (Expo EAS)

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init                     # writes extra.eas.projectId into app.json (enables push)
# edit eas.json → EXPO_PUBLIC_API_URL if your Render URL differs
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://ptzjfymlhixeizixruvn.supabase.co --environment production
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_... --environment production
npx eas-cli@latest build -p android --profile preview      # installable APK for testing
npx eas-cli@latest build -p android --profile production   # AAB for Google Play
```

iOS needs an Apple Developer account (paid). The iOS config (`bundleIdentifier`, permission texts) is ready.

## 5. Smoke test after deploying

1. Sign up in the app → confirm email → log in.
2. Promote yourself to admin (SQL in ENVIRONMENT_SETUP.md) → admin portal login works; a non-admin account is refused.
3. Create a category in the portal.
4. From a second account: apply as seller with an ID photo → approve in portal → add a product with a photo → submit → approve.
5. From the first account: add to cart → checkout → seller accepts → ready → completes with payment → buyer leaves a review.
6. Check the dashboard numbers, activity log and seller earnings.

## Rollback

- Render/Vercel: redeploy the previous successful deploy from the dashboard.
- Database: migrations are additive. Restore from Supabase backups for data issues (see DATABASE_SCHEMA.md).
