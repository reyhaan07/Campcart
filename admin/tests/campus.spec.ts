import { expect, test } from "@playwright/test";
import { login, seed, stubSupabaseAuth } from "./fixtures";

// Notices & events shown on the app's campus home screen.
test.beforeEach(async ({ page }) => {
  await stubSupabaseAuth(page, { "admin@e2e.test": seed.admin });
});

test("post and delete a notice and an event", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Notices & events" }).click();
  await expect(page.getByRole("heading", { name: "Notices & events" })).toBeVisible();

  await page.getByRole("button", { name: "Post notice" }).click();
  await expect(page.getByText("Give the notice a title.")).toBeVisible();
  await page.getByLabel("Title").fill("Library closed on Friday");
  await page.getByLabel("Details (optional)").fill("Reopens Monday 9 am.");
  await page.getByRole("button", { name: "Post notice" }).click();
  await expect(page.getByRole("row", { name: /Library closed on Friday/ })).toBeVisible();

  const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await page.getByLabel("Event").fill("College Fest");
  await page.getByLabel("Date").fill(soon);
  await page.getByLabel("Place (optional)").fill("Main ground");
  await page.getByRole("button", { name: "Add event" }).click();
  await expect(page.getByRole("row", { name: /College Fest/ })).toBeVisible();
  await page.screenshot({ path: "/tmp/admin-campus.png", fullPage: true });

  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete notice Library closed on Friday" }).click();
  await expect(page.getByRole("row", { name: /Library closed on Friday/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete event College Fest" }).click();
  await expect(page.getByText("No events yet.")).toBeVisible();
});
