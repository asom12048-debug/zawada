import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "./helpers/test-request";
const mocks = vi.hoisted(() => ({ agent: vi.fn(), role: vi.fn(), query: vi.fn(), write: vi.fn(), tx: vi.fn(), hash: vi.fn() }));
vi.mock("@/lib/shop-field-agents", () => ({ currentFieldAgent: mocks.agent }));
vi.mock("@/lib/authorize", () => ({ requireRole: mocks.role }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $executeRaw: mocks.write, $transaction: mocks.tx } }));
vi.mock("bcryptjs", () => ({ hash: mocks.hash }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { enrollFieldShop, sendFieldShopCode } from "../src/app/(driver)/driver/shops/actions";
import { activateFieldShop } from "../src/app/(auth)/activate-shop/actions";
import { reviewShopBonus } from "../src/app/(admin)/admin/shop-enrollment/actions";
import { GET } from "../src/app/api/field-shop-photo/[id]/route";

beforeEach(() => {
 vi.resetAllMocks();
 mocks.role.mockResolvedValue({ user: { id: "admin" } });
 mocks.tx.mockImplementation(fn => fn({ $queryRaw: vi.fn(), $executeRaw: mocks.write }));
});

describe("field shop workflow boundaries", () => {
 it("does not send a code or create a shop without the field grant", async () => {
  mocks.agent.mockResolvedValue(null);
  expect((await sendFieldShopCode("0590000000")).ok).toBe(false);
  expect((await enrollFieldShop(new FormData())).ok).toBe(false);
  expect(mocks.tx).not.toHaveBeenCalled();
 });
 it("requires a live activation entry before replacing the password", async () => {
  const email = "shop-1d3303bc-6284-44c8-b44e-99a0499db120@retailer.invalid";
  const token = "a".repeat(32);
  mocks.query.mockResolvedValueOnce([{ id: "u1" }]).mockResolvedValueOnce([]);
  mocks.write.mockResolvedValueOnce(1);
  mocks.hash.mockResolvedValue("derived-test-hash");
  expect(await activateFieldShop(email, token, "synthetic-password-1")).toBe(true);
  expect(mocks.write.mock.calls[0][0].join("")).toContain('e."activationExpires" > NOW()');
  expect(await activateFieldShop(email, token, "synthetic-password-2")).toBe(false);
  expect(mocks.write).toHaveBeenCalledTimes(1);
 });
 it("requires approved, unpaid bonus status and records a payroll reference", async () => {
  const form = new FormData(); form.set("storeId", "s1"); form.set("mode", "paid"); form.set("payrollRef", "PAY-TEST");
  mocks.write.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  expect(await reviewShopBonus("", form)).toContain("تم تسجيل الصرف");
  expect(mocks.role).toHaveBeenCalledWith(["ADMIN"]);
  expect(mocks.write.mock.calls[0][0].join("")).toContain('"approvedAt" IS NOT NULL AND "paidAt" IS NULL');
  expect(mocks.write.mock.calls[0].slice(1)).toEqual(["admin", "PAY-TEST", "s1"]);
  expect(await reviewShopBonus("", form)).toContain("لم يتم التغيير");
 });
 it("does not query photos when access is denied", async () => {
  mocks.role.mockRejectedValue(new Error("denied"));
  const response = await GET(testRequest("/api/field-shop-photo/s1"), { params: Promise.resolve({ id: "s1" }) });
  expect(response.status).toBe(404);
  expect(mocks.query).not.toHaveBeenCalled();
 });
});
