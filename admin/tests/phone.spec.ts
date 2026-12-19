import { expect, test } from "@playwright/test";
import { login, seed, stubSupabaseAuth } from "./fixtures";

// A buyer's mobile number is compulsory: the admin sees who is missing one and can remind them.
test.beforeEach(async ({ page }) => {
  await stubSupabaseAuth(page, { "admin@e2e.test": seed.admin });
});

test("users without a mobile number: banner, filter and in-app reminder", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Users" }).click();
  const banner = page.getByRole("status").filter({ hasText: "added a mobile number" });
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Show them" }).click();
  await expect(page.getByRole("row", { name: /nophone@e2e\.test/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /buyer@e2e\.test/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /nophone@e2e\.test/ }).getByText("Missing")).toBeVisible();
  await banner.getByRole("button", { name: "Send in-app reminder" }).click();
  await expect(banner.getByText(/In-app reminder sent to \d+\./)).toBeVisible();
  await expect(banner.getByRole("button", { name: "Reminder sent" })).toBeDisabled();
  await page.screenshot({ path: "/tmp/admin-phone.png" });
});
