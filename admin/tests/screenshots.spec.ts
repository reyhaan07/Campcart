import { test } from "@playwright/test";
import { login, seed, stubSupabaseAuth } from "./fixtures";

// Visual check only (no assertions): SCREENSHOTS=1 npm run test:e2e -- screenshots
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture");

test("capture key pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await stubSupabaseAuth(page, { "admin@e2e.test": seed.admin });
  await page.goto("/login");
  await page.screenshot({ path: "/tmp/shot-login.png" });
  await login(page);
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "/tmp/shot-dashboard.png", fullPage: true });
  await page.goto(`/sellers/${seed.applicant}`);
  await page.getByText("E2E002").waitFor();
  await page.screenshot({ path: "/tmp/shot-seller.png", fullPage: true });
  await page.goto(`/products/${seed.pending_product}`);
  await page.getByText("Approval history").waitFor();
  await page.screenshot({ path: "/tmp/shot-product.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/orders");
  await page.getByRole("cell", { name: seed.order_number }).waitFor();
  await page.screenshot({ path: "/tmp/shot-orders-mobile.png" });
});
