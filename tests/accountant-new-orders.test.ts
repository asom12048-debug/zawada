import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ role: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/authorize", () => ({ requireRole: mocks.role }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findMany: mocks.findMany } } }));
import { loadAccountantNewOrders, newOrdersPage } from "../src/lib/accountant-new-orders";

beforeEach(() => { vi.resetAllMocks(); mocks.role.mockResolvedValue(undefined); mocks.findMany.mockResolvedValue([]); });
describe("accountant new-orders access and data minimization", () => {
 it("denies unauthorized actors before reading any orders", async () => {
  mocks.role.mockRejectedValue(new Error("FORBIDDEN"));
  await expect(loadAccountantNewOrders("1")).rejects.toThrow("FORBIDDEN");
  expect(mocks.findMany).not.toHaveBeenCalled();
 });
 it("checks live accountant/admin roles before querying", async () => {
  await loadAccountantNewOrders("1");
  expect(mocks.role).toHaveBeenCalledWith(["ADMIN", "ACCOUNTANT"]);
  expect(mocks.role.mock.invocationCallOrder[0]).toBeLessThan(mocks.findMany.mock.invocationCallOrder[0]);
 });
 it("excludes delivered and postponed orders and selects no private fields", async () => {
  await loadAccountantNewOrders("1");
  const options = mocks.findMany.mock.calls[0][0];
  expect(options.where.status.in).toEqual(["PENDING_PROCUREMENT", "LOADED_ON_VEHICLE"]);
  expect(options.select).toEqual({ id: true, status: true, createdAt: true, finalPayableCod: true, retailer: { select: { shopName: true } } });
  expect(options.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
 });
 it("paginates with a bounded index and one lookahead row", async () => {
  mocks.findMany.mockResolvedValue(Array.from({ length: 26 }, (_, i) => ({ id: String(i) })));
  const result = await loadAccountantNewOrders("2");
  expect(result.rows).toHaveLength(25);
  expect(result.hasNext).toBe(true);
  expect(mocks.findMany.mock.calls[0][0]).toMatchObject({ skip: 25, take: 26 });
  expect(newOrdersPage("99999999")).toBe(1);
  expect(newOrdersPage("0")).toBe(1);
 });
});
