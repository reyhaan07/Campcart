# Manual steps (need your accounts)

Everything else is automated or already done. Do these in order; each takes 2–10 minutes.

## 1. Add categories (admin portal)
https://campcart-admin.vercel.app/categories → **Add category**. Add at least 2–3, e.g. *Books*, *Electronics*, *Stationery*. Sellers can't list products until a category exists.

## 2. Install and test the Android app
1. On the phone, open the latest APK link from expo.dev → campcart → **Builds**.
2. Install it. Allow installs from Chrome, and if Play Protect asks, tap **Install anyway**.
3. Open CampCart → **Continue with Google** → pick a test user. You should return to the app and see **Complete profile**.
4. Run the smoke test in DEPLOYMENT.md: seller application → approve → product → approve → order → complete → review.

If a step fails, note the step and take a screenshot; the API and Supabase logs can then be checked.

## 3. Let any Gmail account use Google sign-in
https://console.cloud.google.com/auth/audience. Make sure the **CampCart** project is selected at the top-left, then:
- **Publish app** → confirm. Google doesn't need to review it, because it only asks for email and profile.
- *Or* keep it in Testing and add specific people under **Test users** (up to 100).

## 4. Turn on push notifications (Firebase, free)
1. https://console.firebase.google.com → **Add project** → name it `CampCart` (Analytics can be off).
2. In the project, click **Add app → Android**. Package name: `app.campcart.mobile`. Register.
3. **Download `google-services.json`.** It isn't a secret, so you can send it in chat or commit it to `mobile/`.
4. Go to ⚙ **Project settings → Service accounts → Generate new private key**. A JSON file downloads. **This file is secret: don't paste it in chat or commit it.**
5. Upload that secret file to Expo: https://expo.dev/accounts/reyhaanss-team/projects/campcart/credentials → **Android** → `app.campcart.mobile` → **FCM V1 service account key** → **Add** → upload.
6. Then the app config needs wiring to `google-services.json` and a new APK build. Ask Claude to do this.

## 5. Turn on online payments (Razorpay test mode, no PAN needed)
1. Sign up or log in at https://dashboard.razorpay.com. Make sure the toggle at the top says **Test Mode**.
2. Go to **Account & Settings → API Keys → Generate Test Key**. You get a **Key ID** (`rzp_test_…`) and a **Key Secret**. The secret is shown only once. **Don't paste it in chat.**
3. Go to **Accounts & Settings → Webhooks → + Add New Webhook**:
   - Webhook URL: `https://campcart-api.onrender.com/api/v1/payments/razorpay/webhook`
   - Secret: type a long random password and keep it for step 4.
   - Active events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`
   - Click **Create Webhook**.
4. In Render, go to https://dashboard.render.com → **campcart-api** → **Environment** → **Add Environment Variable**, and add:
   - `PAYMENT_PROVIDER` = `razorpay`
   - `RAZORPAY_KEY_ID` = your `rzp_test_…` key ID
   - `RAZORPAY_KEY_SECRET` = your key secret
   - `RAZORPAY_WEBHOOK_SECRET` = the webhook secret from step 3
   - `PUBLIC_API_URL` = `https://campcart-api.onrender.com`

   Then click **Save, rebuild and deploy**.
5. Test it: in the app, Checkout → **Pay online now** → Place order → Pay.
   - **UPI:** enter `success@razorpay` (or `failure@razorpay` to test a failure).
   - **Card:** use one of Razorpay's test cards, listed at https://razorpay.com/docs/payments/payments/test-card-details/.
6. **Going live (later):** complete Razorpay KYC (PAN, bank account), generate **Live** keys, create the same webhook in Live mode, and replace the three secrets in Render. No code changes are needed.

## 6. Optional, when you have real users
- **Render** → `campcart-api` → upgrade from the free plan. This removes the 30–60 s wake-up after 15 minutes idle.
- **Supabase** free projects pause after about a week with no activity. If that happens, open the dashboard and click **Restore**, or upgrade to Pro.
- **Play Store:** needs a Google Play developer account (one-time $25). Then build with the `production` profile and upload the AAB.
