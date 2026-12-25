import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { decode, encode } from "next-auth/jwt";
import { expect, test } from "@playwright/test";

// The standard browser shards do not generate Prisma Client. Never load it at
// module evaluation time: only the isolated PostgreSQL browser job needs it.
test.skip(process.env.RUN_DB_E2E !== "true", "requires isolated PostgreSQL browser E2E harness");

test("rejects bad credentials and refuses an expired NextAuth JWT", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-1280", "authentication lifecycle runs once per isolated database on desktop");
  test.setTimeout(90_000);
  const databaseUrl = process.env.DATABASE_URL;
  const secret = process.env.AUTH_SECRET;
  if (!databaseUrl || !secret) throw new Error("DATABASE_URL and AUTH_SECRET are required for isolated PostgreSQL browser E2E");
  const [{ PrismaPg }, { PrismaClient }] = await Promise.all([
    import("@prisma/adapter-pg"),
    import("../../src/generated/prisma/client"),
  ]);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const email = `auth-expiry-${randomUUID()}@example.test`;
  const password = `Expiry-${randomUUID()}-A9!`;
  let accountId: string | undefined;
  try {
    const account = await prisma.user.create({ data: {
      email, name: "Isolated NextAuth expiry fixture", role: "ADMIN",
      passwordHash: await hash(password, 12),
    } });
    accountId = account.id;
    await page.goto("/login?callbackUrl=%2Fadmin%2Fpassword-recovery");
    await page.getByLabel("رقم الجوال أو البريد الإلكتروني", { exact: true }).fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill("Wrong-password-123!");
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await expect(page.locator(".login-error")).toContainText("تعذر تسجيل الدخول");
    await page.getByLabel("كلمة المرور", { exact: true }).fill(password);
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/admin/password-recovery", { timeout: 30_000 });

    const sessionCookie = (await page.context().cookies()).find(cookie => cookie.name.includes("session-token"));
    expect(sessionCookie?.httpOnly).toBe(true);
    if (!sessionCookie) throw new Error("NextAuth session cookie was not issued");
    const decoded = await decode({ token: sessionCookie.value, secret });
    if (!decoded) throw new Error("Unable to decode the issued NextAuth session for expiry fault injection");
    const expiredToken = await encode({ token: decoded, secret, maxAge: -60 });
    await page.context().addCookies([{
      name: sessionCookie.name,
      value: expiredToken,
      url: new URL(page.url()).origin,
      httpOnly: sessionCookie.httpOnly,
      secure: sessionCookie.secure,
      sameSite: sessionCookie.sameSite ?? "Lax",
    }]);
    const sessionState = await page.request.get("/api/internal/session-state", { failOnStatusCode: false });
    expect(sessionState.status()).toBe(401);
    await page.goto("/admin/password-recovery");
    await expect(page).toHaveURL(url => url.pathname === "/login", { timeout: 30_000 });
  } finally {
    if (accountId) await prisma.user.delete({ where: { id: accountId } });
    await prisma.$disconnect();
  }
});

test("logout clears the NextAuth session cookie and protects the next request", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-1280", "authentication lifecycle runs once per isolated database on desktop");
  test.setTimeout(90_000);
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL required for isolated PostgreSQL browser E2E");
  const [{ PrismaPg }, { PrismaClient }] = await Promise.all([
    import("@prisma/adapter-pg"),
    import("../../src/generated/prisma/client"),
  ]);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const email = `auth-logout-${randomUUID()}@example.test`;
  const password = `Logout-${randomUUID()}-A9!`;
  let accountId: string | undefined;
  try {
    const account = await prisma.user.create({ data: {
      email, name: "Isolated NextAuth logout fixture", role: "ADMIN",
      passwordHash: await hash(password, 12),
    } });
    accountId = account.id;
    await page.goto("/login?callbackUrl=%2Fadmin%2Fpassword-recovery");
    await page.getByLabel("رقم الجوال أو البريد الإلكتروني", { exact: true }).fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(password);
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/admin/password-recovery", { timeout: 30_000 });
    expect((await page.context().cookies()).some(cookie => cookie.name.includes("session-token"))).toBe(true);

    await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/login", { timeout: 30_000 });
    expect((await page.context().cookies()).some(cookie => cookie.name.includes("session-token"))).toBe(false);
    await page.goto("/admin/password-recovery");
    await expect(page).toHaveURL(url => url.pathname === "/login", { timeout: 30_000 });
  } finally {
    if (accountId) await prisma.user.delete({ where: { id: accountId } });
    await prisma.$disconnect();
  }
});

test("NextAuth cookie is revoked after credential rotation and cannot access admin operations", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-1280", "authentication lifecycle runs once per isolated database on desktop");
  test.setTimeout(90_000);
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL required for isolated PostgreSQL E2E");
  const [{ PrismaPg }, { PrismaClient }] = await Promise.all([
    import("@prisma/adapter-pg"),
    import("../../src/generated/prisma/client"),
  ]);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const email = `auth-revocation-${randomUUID()}@example.test`;
  const initialPassword = `Initial-${randomUUID()}!`;
  const newPassword = `Rotated-${randomUUID()}!`;
  let accountId: string | undefined;
  try {
    const account = await prisma.user.create({ data: {
      email, name: "Isolated NextAuth revocation fixture", role: "ADMIN",
      passwordHash: await hash(initialPassword, 12),
    } });
    accountId = account.id;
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
    await prisma.user.update({ where: { id: accountId }, data: { passwordHash: await hash(newPassword, 12), passwordChangeRequired: true } });
    const revoked = await page.request.get("/api/internal/session-state", { failOnStatusCode: false });
    expect(revoked.status()).toBe(401);
    const protectedMutation = await page.request.post("/api/admin/users/reset-password", {
      data: { userId: accountId }, failOnStatusCode: false,
      headers: { origin: new URL(page.url()).origin },
    });
    expect([401, 403]).toContain(protectedMutation.status());
    await page.goto("/admin/password-recovery");
    await expect(page).toHaveURL(url => url.pathname === "/login", { timeout: 30_000 });
  } finally {
    if (accountId) await prisma.user.delete({ where: { id: accountId } });
    await prisma.$disconnect();
  }
});
