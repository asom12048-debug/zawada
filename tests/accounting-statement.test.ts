import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "./helpers/test-request";
const mocks = vi.hoisted(() => ({ role: vi.fn(), sql: vi.fn(), exec: vi.fn(), tx: vi.fn() }));
vi.mock("@/lib/authorize", () => ({ requireRole: mocks.role, HttpError: class HttpError extends Error { constructor(public status: number, message: string) { super(message); } } }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.tx } }));
import { statementPeriod } from "../src/lib/accounting-statement";
import { GET } from "../src/app/api/accountant/statement-export/route";
const request = (store = "shop-a") => testRequest("/api/accountant/statement-export", `store=${store}&from=2026-01-01&to=2026-01-31`);
const tx = { $queryRaw: mocks.sql, $executeRaw: mocks.exec };
beforeEach(() => {
 vi.resetAllMocks();
 mocks.role.mockResolvedValue({});
 mocks.tx.mockImplementation((callback: (db: typeof tx) => unknown) => callback(tx));
});
describe("account statements", () => {
 it("validates calendar dates and uses an inclusive final UTC day", () => {
  expect(statementPeriod("2026-02-30", "2026-03-01")).toBeNull();
  expect(statementPeriod("2026-01-31", "2026-01-01")).toBeNull();
  expect(statementPeriod("2026-01-01", "2027-01-03")).toBeNull();
  expect(statementPeriod("2026-01-01", "2026-01-31")?.end).toBe("2026-02-01T00:00:00.000Z");
 });
 it("denies unauthorized downloads before querying", async () => {
  const { HttpError } = await import("@/lib/authorize");
  mocks.role.mockRejectedValue(new HttpError(403, "FORBIDDEN"));
  expect((await GET(request())).status).toBe(403);
  expect(mocks.role).toHaveBeenCalledWith(["ADMIN", "ACCOUNTANT"]);
  expect(mocks.tx).not.toHaveBeenCalled();
 });
 it("exports exact money, filter bounds and safe receipt text", async () => {
  mocks.sql.mockResolvedValue([{ shop: "محل", opening: "100.50", closing: "80.25", review: 1n, occurredAt: new Date("2026-01-10T12:00:00Z"), kind: 1, orderId: "o", reference: "=1+1", method: "CASH", debit: "0.00", credit: "20.25", balance: "80.25" }]);
  const response = await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="account-statement.csv"');
  expect(mocks.sql.mock.calls[0].slice(1)).toEqual(["shop-a", "2026-01-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z", 5001]);
  const csv = await response.text();
  expect(csv).toContain('"رصيد افتتاحي","","","","","","100.50"');
  expect(csv).toContain('"دفعة","o","· =1+1","نقدًا","0.00","20.25","80.25"');
  expect(csv).toContain('"رصيد ختامي","","","","","","80.25"');
 });
 it.each(["accountant-c", "accountant-d"])("%s can export statements for either store", async accountantId => {
  mocks.role.mockResolvedValue({ user: { id: accountantId, role: "ACCOUNTANT" } });
  for (const store of ["shop-a", "shop-b"]) {
   mocks.sql.mockResolvedValueOnce([{ shop: store, opening: "0.00", closing: "25.00", review: 0n, occurredAt: null, kind: null, orderId: null, reference: null, method: null, debit: null, credit: null, balance: null }]);
   const response = await GET(request(store));
   expect(response.status).toBe(200);
   expect(mocks.sql.mock.calls.at(-1)?.slice(1)).toEqual([store, "2026-01-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z", 5001]);
  }
  expect(mocks.role).toHaveBeenCalledTimes(2);
  expect(mocks.role).toHaveBeenNthCalledWith(1, ["ADMIN", "ACCOUNTANT"]);
 });
 it("does not download a missing store or a truncated statement", async () => {
  mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce(Array(5001).fill({}));
  expect((await GET(request())).status).toBe(404);
  const oversized = await GET(request());
  expect(oversized.status).toBe(422);
  expect(oversized.headers.has("content-disposition")).toBe(false);
 });
});
