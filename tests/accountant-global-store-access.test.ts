import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ role: vi.fn(), sql: vi.fn(), transaction: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/authorize", () => ({ requireRole: mocks.role }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.sql, $transaction: mocks.transaction, order: { findMany: mocks.findMany } } }));
import { financialSales } from "../src/lib/accounting-report";
import { loadAccountingControl } from "../src/lib/accounting-control";
import { listReceivables } from "../src/lib/accounting-receivables";
import { loadAccountantNewOrders } from "../src/lib/accountant-new-orders";

const stores = [
 { id: "store-a", shop: "Store A", deliveredAt: new Date("2026-12-01T10:00:00Z"), payment: "DELIVERED_PAID" as const, amount: "100.00" },
 { id: "store-b", shop: "Store B", deliveredAt: new Date("2026-12-02T10:00:00Z"), payment: "DELIVERED_CREDIT" as const, amount: "200.00" },
];
const receivables = [
 { id: "order-a", shop: "Store A", deliveredAt: new Date("2026-12-01T10:00:00Z"), original: "100.00", paid: "0.00", remaining: "100.00", eligible: true },
 { id: "order-b", shop: "Store B", deliveredAt: new Date("2026-12-02T10:00:00Z"), original: "200.00", paid: "0.00", remaining: "200.00", eligible: true },
];
const tx = { $queryRaw: mocks.sql };
beforeEach(() => {
 vi.resetAllMocks();
 mocks.role.mockImplementation(async () => ({ user: { id: "accountant-c", role: "ACCOUNTANT" } }));
 mocks.sql.mockImplementation(async () => []);
 mocks.transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
 mocks.findMany.mockResolvedValue([]);
});
describe("approved global accountant store visibility", () => {
 it.each(["accountant-c", "accountant-d"])("%s can read financial sales from both stores", async accountantId => {
  mocks.role.mockResolvedValue({ user: { id: accountantId, role: "ACCOUNTANT" } });
  mocks.sql.mockResolvedValueOnce(stores).mockResolvedValueOnce([{ sales: "300.00", paid: "100.00", credit: "200.00", cash: "100.00" }]);
  const report = await financialSales("30", "1", "screen", new Date("2026-12-24T00:00:00Z"));
  expect(report.rows.map(row => row.id)).toEqual(["store-a", "store-b"]);
  expect(mocks.role).toHaveBeenCalledWith(["ADMIN", "ACCOUNTANT"]);
  const query = mocks.sql.mock.calls[0][0].join("");
  expect(query).toContain('JOIN "RetailerStore" s ON s."id" = o."retailerId"');
  expect(query).not.toMatch(/(?:accountant|actorId|assignedStore|storeAssignment)/i);
 });
 it.each(["accountant-c", "accountant-d"])("%s can see receivables and balances across both stores", async accountantId => {
  mocks.role.mockResolvedValue({ user: { id: accountantId, role: "ACCOUNTANT" } });
  mocks.sql.mockResolvedValueOnce([{ remaining: "300.00", paid: "0.00", review: 0n }]).mockResolvedValueOnce(receivables);
  const list = await listReceivables("", "open", "1");
  expect(list.rows.map(row => row.id)).toEqual(["order-a", "order-b"]);
  expect(mocks.sql.mock.calls[1][0].join("")).toContain('FROM "AccountingReceivable"');
  const receivablesQuery = mocks.sql.mock.calls[1];
  expect(receivablesQuery[0].join("")).toContain('"retailerId" =');
  expect(receivablesQuery[1]).toBe(""); // Empty store filter means all stores; the optional predicate is intentionally unbounded.
  mocks.sql.mockReset();
  mocks.sql.mockResolvedValueOnce([{ id: "store-a", shop: "Store A", orders: 1n, remaining: "100.00", recent: "100.00", middle: "0", older: "0", oldest: "0" }, { id: "store-b", shop: "Store B", orders: 1n, remaining: "200.00", recent: "200.00", middle: "0", older: "0", oldest: "0" }]);
  const control = await loadAccountingControl({});
  expect(control.rows.map(row => row.id)).toEqual(["store-a", "store-b"]);
  expect(mocks.sql.mock.calls[0][0].join("")).not.toMatch(/(?:accountant|actorId|assignedStore|storeAssignment)/i);
 });
 it.each(["accountant-c", "accountant-d"])("%s can view open orders from both stores", async accountantId => {
  mocks.role.mockResolvedValue({ user: { id: accountantId, role: "ACCOUNTANT" } });
  mocks.findMany.mockResolvedValue([{ id: "order-a", retailer: { shopName: "Store A" } }, { id: "order-b", retailer: { shopName: "Store B" } }]);
  const report = await loadAccountantNewOrders("1");
  expect(report.rows.map(row => row.id)).toEqual(["order-a", "order-b"]);
  expect(mocks.findMany.mock.calls[0][0].where).toEqual({ status: { in: ["PENDING_PROCUREMENT", "LOADED_ON_VEHICLE"] } });
 });
});