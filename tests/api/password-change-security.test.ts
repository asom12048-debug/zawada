import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ session: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), compare: vi.fn(), hash: vi.fn(), transaction: vi.fn(), query: vi.fn(), execute: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique, updateMany: mocks.updateMany }, $transaction: mocks.transaction } }));
vi.mock("bcryptjs", () => ({ compare: mocks.compare, hash: mocks.hash }));
import { POST } from "@/app/api/account/change-password/route";

const input = { currentPassword: "old-password-1234", newPassword: "new-password-123456" };
const request = (body: unknown = input, type = "application/json") => new Request(testRequest("/api/account/change-password").url, { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });

beforeEach(() => {
 vi.resetAllMocks();
 mocks.session.mockResolvedValue({ user: { id: "user-1" } });
 mocks.findUnique.mockResolvedValue({ passwordHash: "stored-old-hash", passwordChangeRequired: true, role: "ADMIN" });
 mocks.compare.mockImplementation(async (password: string) => password === input.currentPassword);
 mocks.hash.mockResolvedValue("new-hash");
 mocks.updateMany.mockResolvedValue({ count: 1 });
 mocks.query.mockResolvedValue([{ storeId: "store-a" }]);
 mocks.execute.mockResolvedValue(1);
 mocks.transaction.mockImplementation(fn => fn({ user: { updateMany: mocks.updateMany }, $queryRaw: mocks.query, $executeRaw: mocks.execute }));
});

describe("mandatory password rotation", () => {
 it("rejects unauthenticated changes before accessing the database", async () => {
  mocks.session.mockResolvedValue(null);
  expect((await POST(request())).status).toBe(401);
  expect(mocks.findUnique).not.toHaveBeenCalled();
 });
 it("rejects wrong current password without modifying credentials", async () => {
  mocks.compare.mockResolvedValue(false);
  expect((await POST(request())).status).toBe(403);
  expect(mocks.updateMany).not.toHaveBeenCalled();
 });
 it("rejects reused password and invalid request bodies", async () => {
  expect((await POST(request({ currentPassword: input.currentPassword, newPassword: input.currentPassword }))).status).toBe(400);
  expect((await POST(request({ ...input, extra: true }))).status).not.toBe(200);
  expect((await POST(request(input, "text/plain"))).status).toBe(415);
 });
 it("keeps staff minimum at 16 characters", async () => {
  expect((await POST(request({ ...input, newPassword: "ten-chars!" }))).status).toBe(400);
  expect(mocks.updateMany).not.toHaveBeenCalled();
 });
 it("atomically rotates staff password and clears first-login requirement", async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(mocks.hash).toHaveBeenCalledWith(input.newPassword, 12);
  expect(mocks.updateMany).toHaveBeenCalledWith({ where: { id: "user-1", passwordHash: "stored-old-hash" }, data: { passwordHash: "new-hash", passwordChangeRequired: false } });
  expect(JSON.stringify(await response.json())).not.toContain(input.newPassword);
 });
 it("accepts 10-character retailer passwords and consumes enrollment", async () => {
  mocks.findUnique.mockResolvedValue({ passwordHash: "stored-old-hash", passwordChangeRequired: true, role: "RETAILER" });
  expect((await POST(request({ ...input, newPassword: "ten-chars!" }))).status).toBe(200);
  expect(mocks.transaction).toHaveBeenCalledOnce();
  expect(mocks.execute).toHaveBeenCalledOnce();
  expect(mocks.updateMany.mock.calls[0][0].where.passwordChangeRequired).toBe(true);
 });
 it("rejects expired or reused retailer enrollment without updating password", async () => {
  mocks.findUnique.mockResolvedValue({ passwordHash: "stored-old-hash", passwordChangeRequired: true, role: "RETAILER" });
  mocks.query.mockResolvedValue([]);
  expect((await POST(request())).status).toBe(403);
  expect(mocks.updateMany).not.toHaveBeenCalled();
 });
 it("rejects concurrent retailer redemption", async () => {
  mocks.findUnique.mockResolvedValue({ passwordHash: "stored-old-hash", passwordChangeRequired: true, role: "RETAILER" });
  mocks.execute.mockResolvedValue(0);
  expect((await POST(request())).status).toBe(409);
 });
 it("rejects concurrent staff credential update", async () => {
  mocks.updateMany.mockResolvedValue({ count: 0 });
  expect((await POST(request())).status).toBe(409);
 });
});
