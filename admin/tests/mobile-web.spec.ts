import { test } from "@playwright/test";
import { seed, stubSupabaseAuth } from "./fixtures";

// Visual check of the Expo app rendered for web (MOBILE_WEB=1). No assertions; screenshots only.
test.skip(!process.env.MOBILE_WEB, "set MOBILE_WEB=1");
test.use({ baseURL: "http://localhost:8090", viewport: { width: 390, height: 844 } });

test("buyer screens", async ({ page }) => {
  await stubSupabaseAuth(page, { "buyer@e2e.test": seed.buyer });
  await page.goto("/");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/mshots/1-login.png" });
  await page.getByText("Continue with email", { exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("buyer@e2e.test");
  await page.getByLabel("Password", { exact: true }).fill("correct-horse");
  await page.getByText("Log in", { exact: true }).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: "/tmp/mshots/2-home.png" });
  await page.getByText("[E2E] Live Calculator").first().click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/mshots/3-product.png" });
  await page.getByText("Add to cart", { exact: true }).click();
  await page.waitForTimeout(1000);
  await page.goto("/cart");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/mshots/4-cart.png" });
  await page.goto(`/order/${seed.order}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/mshots/5-order.png", fullPage: true });
});
