import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ role: vi.fn(), sql: vi.fn(), products: vi.fn(), orders: vi.fn(), count: vi.fn(), aggregate: vi.fn() }));
vi.mock("@/lib/authorize", () => ({ requireRole: mocks.role }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.sql, product: { findMany: mocks.products }, order: { findMany: mocks.orders, count: mocks.count, aggregate: mocks.aggregate } } }));
import { loadAdminShopProfile, loadProductDemand, loadShopDemand } from "../src/lib/admin-shop-demand";

beforeEach(() => { vi.resetAllMocks(); mocks.role.mockResolvedValue({}); mocks.sql.mockResolvedValue([]); mocks.products.mockResolvedValue([]); mocks.aggregate.mockResolvedValue({ _sum: { finalPayableCod: null } }); });
describe("admin shop and product reports", () => {
 it("authorizes all three reads before querying data", async () => {
  mocks.role.mockRejectedValue(new Error("denied"));
  await expect(loadAdminShopProfile("shop", 1)).rejects.toThrow("denied");
  await expect(loadShopDemand({})).rejects.toThrow("denied");
  await expect(loadProductDemand({})).rejects.toThrow("denied");
  expect(mocks.sql).not.toHaveBeenCalled();
  expect(mocks.products).not.toHaveBeenCalled();
  expect(mocks.aggregate).not.toHaveBeenCalled();
 });
 it("scopes sales to delivered orders for an enrolled shop, independent of order pagination", async () => {
  expect(await loadAdminShopProfile("unknown", 1)).toBeNull();
  expect(mocks.orders).not.toHaveBeenCalled();
  expect(mocks.aggregate).not.toHaveBeenCalled();
  mocks.sql.mockResolvedValue([{ name: "محل تجريبي" }]);
  mocks.orders.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  expect((await loadAdminShopProfile("shop", 2))?.totalSales).toBe("0.00");
  expect(mocks.orders).toHaveBeenCalledWith(expect.objectContaining({ where: { retailerId: "shop" }, skip: 25 }));
  expect(mocks.aggregate).toHaveBeenCalledWith({ where: { retailerId: "shop", status: { in: ["DELIVERED_PAID", "DELIVERED_CREDIT"] } }, _sum: { finalPayableCod: true } });
  mocks.aggregate.mockResolvedValue({ _sum: { finalPayableCod: { toFixed: () => "123.45" } } });
  expect((await loadAdminShopProfile("shop", 3))?.totalSales).toBe("123.45");
 });
 it("sorts the full result set and keeps zero-order rows in demand reports", async () => {
  await loadShopDemand({ agent: "a", sort: "least" });
  const sql = mocks.sql.mock.calls[1][0].join("");
  expect(sql).toContain('LEFT JOIN "Order"');
  expect(sql).toContain(`SUM(o."finalPayableCod") FILTER (WHERE o."status" IN ('DELIVERED_PAID', 'DELIVERED_CREDIT'))`);
  expect(mocks.sql.mock.calls[1].slice(1)).toEqual(["a", "a", "", true, 26, 0]);
  await loadProductDemand({ category: "مشروبات", sort: "most" });
  const productSql = mocks.sql.mock.calls[2][0].join("");
  expect(productSql).toContain('COALESCE(SUM');
  expect(productSql).toContain(`o."status" NOT IN ('POSTPONED_CLOSED', 'CANCELLED')`);
  expect(mocks.sql.mock.calls[2].slice(1)).toEqual(["مشروبات", "مشروبات", "", false, 26, 0]);
 });
});
