import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ role: vi.fn(), tx: vi.fn(), sql: vi.fn(), exec: vi.fn() }));
vi.mock("@/lib/authorize", () => ({
  requireRole: mocks.role,
  HttpError: class HttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.tx } }));

// Use the real statement service, rather than replacing it with a rejected mock.
// This verifies the authorization and record lookup through the route itself.
import { GET } from "../../src/app/api/accountant/statement-export/route";
import { HttpError } from "@/lib/authorize";

const tx = { $queryRaw: mocks.sql, $executeRaw: mocks.exec };
const request = (store: string) => testRequest("/api/accountant/statement-export", `store=${store}&from=2026-01-01&to=2026-01-31`);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.role.mockResolvedValue({ user: { id: "accountant-a", role: "ACCOUNTANT" } });
  mocks.tx.mockImplementation((callback: (db: typeof tx) => unknown) => callback(tx));
});

describe("accounting statement record access boundary", () => {
  it.each([401, 403])("does not return store B's statement when access is denied (%i)", async status => {
    mocks.role.mockRejectedValue(new HttpError(status, "FORBIDDEN"));
    const response = await GET(request("store-b"));
    expect(response.status).toBe(status);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(mocks.role).toHaveBeenCalledWith(["ADMIN", "ACCOUNTANT"]);
    expect(mocks.tx).not.toHaveBeenCalled();
  });

  it("does not reveal statement content for unknown store IDs", async () => {
    mocks.sql.mockResolvedValue([]);
    const response = await GET(request("missing-store"));
    expect(response.status).toBe(404);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(mocks.role).toHaveBeenCalledWith(["ADMIN", "ACCOUNTANT"]);
    expect(mocks.tx).toHaveBeenCalledOnce();
  });
});
