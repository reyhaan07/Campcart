# Deployment

Live as of 15 Dec 2026:

| Part | Where | Status |
|---|---|---|
| Database + Auth + Storage | Supabase `campcart` (`ptzjfymlhixeizixruvn`, Mumbai) | 5 migrations applied; security advisor: 0 issues |
| API | Render `campcart-api` → https://campcart-api.onrender.com (free plan, Singapore) | `/health` ok |
| Admin portal | Vercel `campcart-admin` → https://admin.campcart.dpdns.org (also https://campcart-admin.vercel.app; root `admin`) | live; email and Google sign-in used successfully |
| Buyer & seller website | Vercel `campcart-app` → https://campcart.dpdns.org (also https://campcart-app.vercel.app; root `mobile`) | live |
| Mobile (Android) | Expo project `@reyhaanss-team/campcart` (`84faf1fd-b912-4dad-89cc-bc86bdd5f38a`), profile `preview` | APK built; device testing in progress |

## Configuration that lives outside the repo

- **Supabase → Authentication → URL Configuration**
  - Site URL: `https://campcart-admin.vercel.app`
  - Redirect URLs: `https://campcart.dpdns.org/**`, `https://admin.campcart.dpdns.org/**`, `https://campcart-app.vercel.app/**`, `https://campcart-admin.vercel.app/**`, `campcart://**`, and `exp://**` (only needed for Expo Go)
- **Supabase → Authentication → Providers → Google**: Client ID and secret from the Google Cloud OAuth client (Web application) whose redirect URI is `https://ptzjfymlhixeizixruvn.supabase.co/auth/v1/callback`.
- **Google Cloud → Google Auth Platform → Audience**: while the app is in *Testing*, only listed test users can use Google sign-in. **Publish app** to open it to everyone.
- **Render env**: `DATABASE_URL` (Supabase *Session pooler* URI, IPv4), `SUPABASE_URL`, `CORS_ORIGINS=https://campcart-app.vercel.app,https://campcart-admin.vercel.app,https://campcart.dpdns.org,https://admin.campcart.dpdns.org,http://localhost:5173,http://localhost:8081`. `SUPABASE_JWT_SECRET` stays empty: the project uses asymmetric JWT signing keys, verified through JWKS.
- **Vercel env**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_URL`.
- **Domain `campcart.dpdns.org`**: free name registered at DigitalPlat FreeDomain (https://dashboard.digitalplat.org, signed in with the reyhaan07 GitHub account) on 25 Dec 2026. It **expires 25 Dec 2027**; free renewal opens 120 days before that (from late August 2027) under *Domains → campcart.dpdns.org → Renewal*. Nameservers are `ns1.vercel-dns.com` and `ns2.vercel-dns.com`, so all DNS records live in Vercel → Domains → `campcart.dpdns.org`. The `google-site-verification` TXT record there proves ownership to Google (Search Console *Domain* property, used by the Google sign-in branding check); don't delete it. The apex is attached to `campcart-app`, `admin.` to `campcart-admin`.
- **Expo project → GitHub**: connected to `reyhaan07/Campcart`, base directory `/mobile`.

No secret is committed. The mobile app and admin portal contain only the Supabase URL and the *publishable* key.

## Redeploying

- **API:** push to `main`, and Render redeploys automatically (Blueprint `render.yaml`).
- **Admin:** push to `main`, and Vercel builds production. If the Git hook doesn't fire (this happened once), redeploy the latest `main` commit from the Vercel dashboard.
- **Database:** add a new file in `supabase/migrations/` and apply it to the live project. Migrations are additive; never edit an applied one.
- **Mobile APK:** expo.dev → campcart → **Build from GitHub** → Android, profile `preview`, branch `main`. Or, with the CLI: `cd mobile && npx eas-cli build -p android --profile preview`. The build takes about 15 minutes on the free tier; the APK link expires after 14 days.
- **Play Store:** use the `production` profile (AAB, auto-incrementing version code). This needs a Google Play developer account.
- **iOS:** needs an Apple Developer account. The config (`bundleIdentifier`, permission texts) is ready.

### EAS Build notes
- `mobile/.npmrc` sets `legacy-peer-deps=true`. EAS runs `npm ci`, which otherwise rejects the lock file (jest-expo 58's watch plugin wants jest 30).
- `app.json` must keep `owner` and `extra.eas.projectId`; builds fail in non-interactive mode without them.

### Payments (cash or UPI to CampCart)
- **No payment keys.** The only setting is CampCart's UPI ID, under Admin portal → **Settings → CampCart UPI**. Leave it empty to offer cash only.
- **UPI flow:**
  1. The seller accepts the order.
  2. The buyer sees a QR / UPI link with the exact amount and order number, pays, and enters the 12-digit UTR (plus an optional screenshot, stored in the private `payment-proofs` bucket).
  3. An admin matches the UTR in the bank app: **Finance → UPI to check → Approve / Reject**.
  4. The seller hands over only once the order is paid.
- **Cash flow:** the seller completes the order and confirms the cash, which reports it to CampCart. The commission is added to what the seller owes.
- **Seller balances:** in **Finance → Seller balances**, admins see who owes whom and record each transfer as a settlement (direction, amount, method, reference). Sellers see the same balance in the app.
- **Refunds:** cancelling a paid UPI order creates a refund task, which shows as a red banner on the order. Send the money back by UPI and record the reference.
- **Removed:** the earlier Razorpay integration is gone. If `RAZORPAY_*`, `PAYMENT_PROVIDER` or `PUBLIC_API_URL` are still set on Render, they're unused and can be deleted.

### Push notifications (not enabled yet)
Android push needs Firebase Cloud Messaging:
1. Create a Firebase project and add an Android app with package `app.campcart.mobile`.
2. Download `google-services.json` and commit it as `mobile/google-services.json`. It isn't a secret: it identifies the app and can't send messages. Set `"android.googleServicesFile": "./google-services.json"` in `app.json`.
3. In Firebase → Project settings → Service accounts, generate a private key. **This one is secret.** Upload it on expo.dev → campcart → Credentials → Android → `app.campcart.mobile` → *FCM V1 service account key*. Never commit it or paste it in chat.
4. Rebuild the APK. Until then, `registerForPush` fails quietly and only the in-app notification list works.

## Smoke test after a deploy

1. `GET https://campcart-api.onrender.com/health` returns `{"status":"ok","database":"ok"}`.
2. The admin portal signs in (email and Google), and a non-admin account is refused.
3. Phone: sign in → Complete profile → Home.
4. Seller flow: apply → approve in portal → add a product → approve → visible to buyers.
5. Order flow: buyer checks out → seller confirms → ready → completed with payment → buyer reviews.

## Rollback

- **Render/Vercel:** redeploy the previous successful deploy from the dashboard.
- **Mobile:** reinstall the previous APK (build list on expo.dev).
- **Database:** migrations are additive. For data problems, restore from Supabase backups (daily on the free plan; Pro adds point-in-time recovery).

## Free-tier limits

- Render sleeps after 15 minutes idle, so the first request takes 30–60 s.
- Supabase pauses free projects after about a week with no activity. Restore the project from the dashboard if that happens.
