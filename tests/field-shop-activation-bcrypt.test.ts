import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ compare: vi.fn(), hash: vi.fn(), query: vi.fn(), lock: vi.fn(), write: vi.fn(), tx: vi.fn() }));
vi.mock("bcryptjs", () => ({ compare: mocks.compare, hash: mocks.hash }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.tx } }));
import { activateFieldShop } from "../src/app/(auth)/activate-shop/actions";

const email = "shop-1d3303bc-6284-44c8-b44e-99a0499db120@retailer.invalid";
const temporary = "a".repeat(32);
const password = "synthetic-password-1";
const storedDigest = "$2b$12$fixture";

beforeEach(() => {
 vi.resetAllMocks();
 mocks.query.mockResolvedValue([{ id: "u1", bcryptDigest: storedDigest }]);
 mocks.hash.mockResolvedValue("derived-test-hash");
 mocks.tx.mockImplementation(fn => fn({ $queryRaw: mocks.lock, $executeRaw: mocks.write }));
});

it("rejects a nonmatching activation credential without writing the password", async () => {
 mocks.compare.mockResolvedValue(false);
 expect(await activateFieldShop(email, temporary, password)).toBe(false);
 expect(mocks.compare).toHaveBeenCalledWith(temporary, storedDigest);
 expect(mocks.hash).not.toHaveBeenCalled();
 expect(mocks.tx).not.toHaveBeenCalled();
});

it("consumes the activation exactly once and rejects replay", async () => {
 mocks.compare.mockResolvedValue(true);
 mocks.write.mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
 expect(await activateFieldShop(email, temporary, password)).toBe(true);
 expect(await activateFieldShop(email, temporary, password)).toBe(false);
 expect(mocks.lock).toHaveBeenCalledTimes(2);
 expect(mocks.write.mock.calls[0][0].join("")).toContain('e."activatedAt" IS NULL');
 expect(mocks.write.mock.calls[0].slice(1)).toEqual(["u1", storedDigest]);
 expect(mocks.write.mock.calls[1][0].join("")).toContain('"passwordChangeRequired" = false');
});
