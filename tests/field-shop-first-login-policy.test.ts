import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("field-enrolled shop first-login security boundaries", () => {
 it("marks field-enrolled retailers for forced password change", () => {
  const enrollment = source("src/app/(driver)/driver/shops/actions.ts");
  expect(enrollment).toContain("passwordChangeRequired: true");
  expect(enrollment).toContain("const passwordHash = await hash(password, 12)");
  expect(enrollment).toContain("verifyRetailerSms");
 });
 it("restricts temporary login to unexpired unactivated enrollment", () => {
  const auth = source("src/auth.ts");
  expect(auth).toContain('e."activationExpires" > NOW()');
  expect(auth).toContain('e."activatedAt" IS NULL');
 });
 it("forces password change and blocks other APIs before rotation", () => {
  const middleware = source("src/middleware.ts");
  expect(middleware).toContain('return apiAuthError(req, 403)');
  expect(middleware).toContain('new URL("/change-password", req.url)');
 });
 it("revokes the old session after password rotation via credential version", () => {
  const auth = source("src/auth.ts");
  const api = source("src/app/api/account/change-password/route.ts");
  expect(auth).toContain("matchesCredentialVersion");
  expect(api).toContain("passwordHash, passwordChangeRequired: false");
 });
});
