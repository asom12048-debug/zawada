import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/prisma";

// Uses the running Next.js server and real NextAuth credentials/JWT cookies.
// No auth, JWT, database or HTTP handler mocks are installed.
test.skip(process.env.RUN_DB_E2E !== "true", "requires isolated PostgreSQL browser E2E harness");

test("NextAuth cookie is revoked after credential rotation and cannot access admin operations", async ({ page }) => {
  test.setTimeout(90_000);
  const email = `auth-revocation-${randomUUID()}@example.test`;
  const initialPassword = `Initial-${randomUUID()}!`;
  const newPassword = `Rotated-${randomUUID()}!`;
  const account = await prisma.user.create({ data: {
    email, name: "Isolated NextAuth revocation fixture", role: "ADMIN",
    passwordHash: await hash(initialPassword, 12),
  } });
  try {
    await page.goto("/login?callbackUrl=%2Fadmin%2Fpassword-recovery");
    await page.getByLabel("رقم الجوال أو البريد الإلكتروني", { exact: true }).fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(initialPassword);
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/admin/password-recovery", { timeout: 30_000 });

    const cookies = await page.context().cookies();
    expect(cookies.some(cookie => cookie.name.includes("session-token") && cookie.httpOnly)).toBe(true);
    const valid = await page.request.get("/api/internal/session-state", { failOnStatusCode: false });
    expect(valid.status()).toBe(200);
    expect((await valid.json()).role).toBe("ADMIN");

    // Simulate credential rotation in the isolated test DB, not through a mocked JWT callback.
    await prisma.user.update({ where: { id: account.id }, data: { passwordHash: await hash(newPassword, 12), passwordChangeRequired: true } });
    const revoked = await page.request.get("/api/internal/session-state", { failOnStatusCode: false });
    expect(revoked.status()).toBe(401);

    const protectedMutation = await page.request.post("/api/admin/users/reset-password", {
      data: { userId: account.id }, failOnStatusCode: false,
      headers: { origin: new URL(page.url()).origin },
    });
    expect([401, 403]).toContain(protectedMutation.status());
    await page.goto("/admin/password-recovery");
    await expect(page).toHaveURL(url => url.pathname === "/login", { timeout: 30_000 });
  } finally {
    await prisma.user.delete({ where: { id: account.id } });
  }
});
