import { expect, test } from "@playwright/test";
import { oauthReturnUrl, seed, stubSupabaseAuth, SUPABASE_URL } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await stubSupabaseAuth(page, {});
});

test("Continue with Google sends the user to Supabase's Google authorize endpoint", async ({ page }) => {
  await page.goto("/login");
  const authorize = page.waitForRequest((r) => r.url().startsWith(`${SUPABASE_URL}/auth/v1/authorize`));
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const url = new URL((await authorize).url());
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("redirect_to")).toBe("http://localhost:4173/login");
});

test("returning from Google as an admin opens the dashboard", async ({ page }) => {
  await page.goto(oauthReturnUrl(seed.admin, "admin@e2e.test"));
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("returning from Google as a non-admin is refused with the email shown", async ({ page }) => {
  await page.goto(oauthReturnUrl(seed.buyer, "buyer@e2e.test"));
  await expect(page.getByRole("alert")).toHaveText("buyer@e2e.test does not have administrator access.");
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("a cancelled Google sign-in shows the reason", async ({ page }) => {
  await page.goto("/login?error=access_denied&error_description=The+user+denied+access");
  await expect(page.getByRole("alert")).toHaveText("The user denied access");
});

test("shows a signing-in state while the backend verifies a returning session", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/v1/admin/session", async (route) => { await gate; await route.continue(); });
  await page.goto(oauthReturnUrl(seed.admin, "admin@e2e.test"));
  await expect(page.getByRole("status")).toContainText("Signing you in");
  release();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});
