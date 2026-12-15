import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

export const SUPABASE_URL = process.env.E2E_SUPABASE_URL ?? "https://ptzjfymlhixeizixruvn.supabase.co";
const SECRET = process.env.E2E_JWT_SECRET ?? "e2e-secret-at-least-32-characters-long";

export const seed: Record<string, string> = JSON.parse(readFileSync(process.env.E2E_SEED_FILE ?? "/tmp/e2e_seed.json", "utf8"));

const b64 = (o: object | Buffer) => Buffer.from(o instanceof Buffer ? o : JSON.stringify(o)).toString("base64url");

/** A Supabase-shaped access token signed with the backend's test secret. */
export function token(sub: string, email: string, expiresIn = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub, email, aud: "authenticated", role: "authenticated", iss: `${SUPABASE_URL}/auth/v1`, iat: now, exp: now + expiresIn });
  const sig = createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

/** Stub Supabase Auth's password grant: known test emails get a signed session; anything else is rejected. */
export async function stubSupabaseAuth(page: Page, users: Record<string, string>) {
  await page.route(`${SUPABASE_URL}/auth/v1/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/token") && url.searchParams.get("grant_type") === "password") {
      const { email, password } = route.request().postDataJSON() as { email: string; password: string };
      const id = users[email];
      if (!id || password !== "correct-horse") {
        return route.fulfill({ status: 400, json: { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" } });
      }
      const user = { id, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      return route.fulfill({ json: { access_token: token(id, email), token_type: "bearer", expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: randomUUID(), user } });
    }
    if (url.pathname.endsWith("/logout")) return route.fulfill({ status: 204, body: "" });
    return route.fulfill({ status: 404, json: { msg: "not stubbed" } });
  });
}

export async function login(page: Page, email = "admin@e2e.test") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse");
  await page.getByRole("button", { name: "Sign in" }).click();
}
