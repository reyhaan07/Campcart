# Manual steps (need your accounts)

Everything else is automated or already done. Do these in order; each takes 2–10 minutes.

## 1. Add categories (admin portal)
https://admin.gctcampcart.qzz.io/categories → **Add category**. Add at least 2–3, e.g. *Books*, *Electronics*, *Stationery*. Sellers can't list products until a category exists.

## 2. Install and test the Android app
1. On the phone, open the latest APK link from expo.dev → campcart → **Builds**.
2. Install it. Allow installs from Chrome, and if Play Protect asks, tap **Install anyway**.
3. Open CampCart → **Continue with Google** → pick a test user. You should return to the app and see **Complete profile**.
4. Run the smoke test in DEPLOYMENT.md: seller application → approve → product → approve → order → complete → review.

If a step fails, note the step and take a screenshot; the API and Supabase logs can then be checked.

## 3. Google sign-in for any Google account ✅ done (23 Dec 2026)
Published ("In production") with home page, privacy policy and terms links. Google's branding check, which shows
"CampCart" on the sign-in screen instead of the Supabase address, needs campcart-app.vercel.app verified in Search
Console (done 23 Dec, file `mobile/public/googlefe21c0fca1cc2923.html`; don't delete it). Google said the vercel.app
address isn't "registered to you", so the links now point at the custom domain `gctcampcart.qzz.io`, which is
verified in Search Console as a *Domain* property through a DNS TXT record in Vercel (25 Dec 2026).

## 4. Turn on push notifications (Firebase, free)
1. https://console.firebase.google.com → **Add project** → name it `CampCart` (Analytics can be off).
2. In the project, click **Add app → Android**. Package name: `app.campcart.mobile`. Register.
3. **Download `google-services.json`.** It isn't a secret, so you can send it in chat or commit it to `mobile/`.
4. Go to ⚙ **Project settings → Service accounts → Generate new private key**. A JSON file downloads. **This file is secret: don't paste it in chat or commit it.**
5. Upload that secret file to Expo: https://expo.dev/accounts/reyhaanss-team/projects/campcart/credentials → **Android** → `app.campcart.mobile` → **FCM V1 service account key** → **Add** → upload.
6. Then the app config needs wiring to `google-services.json` and a new APK build. Ask Claude to do this.

## 5. Turn on UPI payments to CampCart
1. Open https://admin.gctcampcart.qzz.io/settings.
2. Under **CampCart UPI**, enter the UPI ID buyers should pay (e.g. `yourname@okaxis`) and the name to show. Click **Save UPI**.
   - Tip: a UPI ID from a business/merchant account handles many small payments better than a personal one.
3. Checkout now offers **Pay CampCart by UPI** besides **Cash at pickup**.
4. Day to day:
   - **Finance → UPI to check:** match each UTR and amount in your bank app, then Approve or Reject.
   - **Finance → Seller balances:** pay sellers their UPI share and collect commission on cash sales, then record each transfer.
   - The bell (top right) shows everything that happens, with an unread count.

## 6. Make sign-up and password-reset emails reach students (Gmail, free)
Supabase's built-in email only delivers to members of your Supabase team, at 2 emails an hour. Without this,
students who sign up with email never get the confirmation link, and *Forgot password* emails don't arrive.
1. Turn on 2-Step Verification for the Gmail account that will send (https://myaccount.google.com/security).
2. Create an app password: https://myaccount.google.com/apppasswords → name it `CampCart Supabase` → copy the 16 letters. **It's a password: type it only into Supabase, never into chat.**
3. Supabase → Authentication → Emails → **SMTP Settings** → turn on **Enable custom SMTP**:
   sender email = that Gmail address, sender name `CampCart`, host `smtp.gmail.com`, port `465`,
   username = the Gmail address, password = the app password → **Save changes**.
4. Supabase → Authentication → **Rate Limits**: emails per hour ≥ 30.

## 7. Turn on nightly backups
Add the two GitHub secrets described in [BACKUPS.md](BACKUPS.md), then run the workflow once by hand.

## 8. Optional, when you have real users
- **Render** → `campcart-api` → upgrade from the free plan. This removes the 30–60 s wake-up outside 08:00–22:00 IST (the keep-awake job covers the daytime).
- **Supabase** free projects pause after about a week with no activity. If that happens, open the dashboard and click **Restore**, or upgrade to Pro.
- **Play Store:** needs a Google Play developer account (one-time $25). Then build with the `production` profile and upload the AAB.
