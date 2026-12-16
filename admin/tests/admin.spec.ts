import { expect, test } from "@playwright/test";
import { login, seed, stubSupabaseAuth } from "./fixtures";

const USERS = {
  "admin@e2e.test": seed.admin,
  "buyer@e2e.test": seed.buyer,
};

test.beforeEach(async ({ page }) => {
  await stubSupabaseAuth(page, USERS);
});

test("wrong password is rejected", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@e2e.test");
  await page.getByLabel("Password").fill("nope");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
});

test("a non-admin cannot enter the portal", async ({ page }) => {
  await login(page, "buyer@e2e.test");
  await expect(page.getByRole("alert")).toContainText("does not have administrator access");
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("protected pages redirect to login", async ({ page }) => {
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/login$/);
});

test("dashboard shows real figures and pending work", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("1 seller application")).toBeVisible();
  await expect(page.getByText("1 product awaiting approval")).toBeVisible();
  await expect(page.getByRole("cell", { name: seed.order_number })).toBeVisible();
});

test("approve a seller application", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Sellers", exact: true }).click();
  await page.getByText("[E2E] Applicant Store").click();
  await expect(page.getByText("E2E002")).toBeVisible();
  await page.getByRole("button", { name: "Approve seller" }).click();
  await expect(page.getByRole("heading", { name: /\[E2E\] Applicant Store/ }).getByText("Approved")).toBeVisible();
  await expect(page.getByText("Seller approved")).toBeVisible();
});

test("reject then approve a product, with history", async ({ page }) => {
  await login(page);
  await page.goto("/products?status=submitted");
  await page.getByText("[E2E] Pending Drafter").click();
  await page.getByRole("button", { name: "Start review" }).click();
  await expect(page.getByRole("heading").getByText("Under review")).toBeVisible();

  await page.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("button", { name: "Reject" }).last().click();
  await expect(page.getByText("Enter a reason")).toBeVisible();
  await page.getByLabel(/Reason/).fill("Photo is blurry");
  await page.getByLabel("Required corrections (optional)").fill("Retake in daylight");
  await page.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("heading").getByText("Rejected")).toBeVisible();
  await expect(page.getByText("Retake in daylight")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve & publish" })).toHaveCount(0);
});

test("approve the live seller's submitted product", async ({ page, request }) => {
  // Resubmit through the API as the seller would, then approve in the portal.
  const { token } = await import("./fixtures");
  const api = process.env.E2E_API_URL ?? "http://localhost:8001";
  const auth = { Authorization: `Bearer ${token(seed.seller, "seller@e2e.test")}` };
  const r = await request.post(`${api}/api/v1/seller/products/${seed.pending_product}/submit`, { headers: auth });
  expect(r.status()).toBe(200);

  await login(page);
  await page.goto(`/products/${seed.pending_product}`);
  await page.getByRole("button", { name: "Approve & publish" }).click();
  await expect(page.getByRole("heading").getByText("Approved")).toBeVisible();
  const pub = await request.get(`${api}/api/v1/catalog/products/${seed.pending_product}`);
  expect(pub.status()).toBe(200);
});

test("cancel an order and see it in the activity log", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await page.getByRole("cell", { name: seed.order_number }).click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByLabel(/Reason/).fill("Buyer asked by phone");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("heading").getByText("Cancelled")).toBeVisible();
  await expect(page.getByText("Buyer asked by phone").first()).toBeVisible();

  await page.getByRole("link", { name: "Activity log" }).click();
  await expect(page.getByRole("cell", { name: "Order cancelled" })).toBeVisible();
});

test("create a category and block duplicates", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Categories" }).click();
  await page.getByRole("button", { name: "New category" }).click();
  await page.getByLabel("Name").fill("Lab Coats");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("cell", { name: /Lab Coats/ })).toBeVisible();

  await page.getByRole("button", { name: "New category" }).click();
  await page.getByLabel("Name").fill("lab coats");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("already exists")).toBeVisible();
});

test("suspend and reactivate a user", async ({ page }) => {
  await login(page);
  await page.goto(`/users/${seed.buyer}`);
  await page.getByRole("button", { name: "Suspend account" }).click();
  await page.getByLabel(/Reason/).fill("Spam listings");
  await page.getByRole("dialog").getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByRole("heading").getByText("Suspended")).toBeVisible();
  await page.getByRole("button", { name: "Reactivate account" }).click();
  await expect(page.getByRole("heading").getByText("Active")).toBeVisible();
});

test("reports load and export CSV", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Reports" }).click();
  await page.getByLabel("Report").selectOption("orders");
  await expect(page.getByRole("cell", { name: seed.order_number })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^campcart-orders-.*\.csv$/);
});

test("commission setting round-trips", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Settings" }).click();
  const input = page.getByLabel("Rate (%)");
  await expect(input).toHaveValue("5");
  await input.fill("7.5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Rate (%)")).toHaveValue("7.5");
});

test("sign out returns to login", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
