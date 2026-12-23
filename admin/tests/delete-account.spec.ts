import { expect, test } from "@playwright/test";
import { login, seed, stubSupabaseAuth } from "./fixtures";

// Account deletion at the person's request: checked, confirmed by typing DELETE, then shown as deleted.
test.beforeEach(async ({ page }) => {
  await stubSupabaseAuth(page, { "admin@e2e.test": seed.admin });
});

test("an admin deletes an account at the user's request", async ({ page }) => {
  await login(page);
  await page.goto(`/users/${seed.leaving}`);
  await expect(page.getByRole("heading", { name: /\[E2E\] Leaving User/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this account?" });
  await expect(dialog.getByText("Kept, without their name or contact details")).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Delete account" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("delete");
  await expect(confirm).toBeEnabled();
  await page.screenshot({ path: "/tmp/admin-delete-dialog.png" });
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: /Deleted user/ })).toBeVisible();
  await expect(page.getByRole("heading").getByText("Deleted", { exact: true })).toBeVisible();
  await expect(page.getByText("at the user’s request")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete account" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reactivate account" })).toHaveCount(0);
});

test("an admin account can't be deleted from the portal", async ({ page }) => {
  await login(page);
  await page.goto(`/users/${seed.admin}`);
  await expect(page.getByRole("heading", { name: /\[E2E\] Admin/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete account" })).toHaveCount(0);
});
