import { expect, test } from "@playwright/test";
import { login, seed, stubSupabaseAuth } from "./fixtures";

// Admin-UPI flow: notification panel, checking a buyer's UPI payment, seller settlements, UPI settings.
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await stubSupabaseAuth(page, { "admin@e2e.test": seed.admin });
});

test("notification bell shows unread activity and opens the related order", async ({ page }) => {
  await login(page);
  const bell = page.getByRole("button", { name: /Notifications, \d+ unread/ });
  await expect(bell).toBeVisible();
  await bell.click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await panel.getByRole("button", { name: new RegExp(`Check UPI payment for ${seed.upi_order_number}`) }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${seed.upi_order}$`));
  await expect(page.getByText("UTR 123456789012")).toBeVisible();
  await page.getByRole("button", { name: /Notifications/ }).click();
  await page.getByRole("link", { name: "View all" }).click();
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
});

test("admin approves a buyer's UPI payment after checking the bank app", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Finance" }).click();
  await expect(page.getByRole("tab", { name: "UPI to check", selected: true })).toBeVisible();
  await expect(page.getByText("Paid to campcart-e2e@okaxis")).toBeVisible();
  await expect(page.getByText("UTR 123456789012")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("No UPI payments waiting")).toBeVisible();
  await page.goto(`/orders/${seed.upi_order}`);
  await expect(page.getByText("Confirmed", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("record a settlement with a seller", async ({ page }) => {
  await login(page);
  await page.goto("/finance?tab=balances");
  const row = page.getByRole("row", { name: /\[E2E\] Live Store/ });
  await expect(row.getByText("Settled")).toBeVisible();
  await expect(row.getByText("live-seller@okicici")).toBeVisible();
  await row.getByRole("button", { name: "Record settlement" }).click();
  const dialog = page.getByRole("dialog", { name: /Record settlement/ });
  await dialog.getByLabel("Amount (₹)").fill("25");
  // Paying the seller by UPI shows a QR for their payout UPI ID and the exact amount.
  await expect(dialog.getByRole("img", { name: "UPI QR to pay ₹25.00 to live-seller@okicici" })).toBeVisible();
  await dialog.screenshot({ path: "/tmp/payout-dialog.png" });
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(dialog.getByText("Enter the UPI / bank reference number.")).toBeVisible();
  await dialog.getByLabel(/Reference/).fill("UPI998877");
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: /\[E2E\] Live Store/ }).getByText("Seller owes CampCart ₹25.00")).toBeVisible();
});

test("UPI settings validate and save", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Settings" }).click();
  const id = page.getByLabel("UPI ID");
  await expect(id).toHaveValue("campcart-e2e@okaxis");
  await id.fill("not a upi id");
  await page.getByRole("button", { name: "Save UPI" }).click();
  await expect(page.getByText(/Enter a UPI ID like name@okaxis/)).toBeVisible();
  await id.fill("campcart.pay@okhdfcbank");
  await page.getByRole("button", { name: "Save UPI" }).click();
  await expect(page.getByText("Saved; buyers can now pay by UPI")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("UPI ID")).toHaveValue("campcart.pay@okhdfcbank");
});
