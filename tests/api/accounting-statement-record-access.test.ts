import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ exportStatement: vi.fn() }));
vi.mock("@/lib/accounting-statement", () => ({ exportAccountStatement: mocks.exportStatement }));
// The route and the simulated service must use the same HttpError constructor.
// This avoids module-identity differences when Vitest isolates the mocked service.
vi.mock("@/lib/authorize", () => ({
  HttpError: class HttpError extends Error {
    constructor(public status: number, message: string, public details?: unknown) { super(message); }
  },
}));
import { GET } from "@/app/api/accountant/statement-export/route";
import { HttpError } from "@/lib/authorize";

beforeEach(() => mocks.exportStatement.mockReset());
const request = (store: string) => testRequest(`/api/accountant/statement-export?store=${store}&from=2026-01-01&to=2026-01-31`);

describe("accounting statement record access boundary", () => {
  it.each([401, 403])("does not return store B's statement when access is denied (%i)", async status => {
    mocks.exportStatement.mockImplementation(async () => { throw new HttpError(status, "FORBIDDEN"); });
    const response = await GET(request("store-b"));
    expect(response.status).toBe(status);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(mocks.exportStatement).toHaveBeenCalledWith("store-b", "2026-01-01", "2026-01-31");
  });

  it("does not reveal statement content for unknown store IDs", async () => {
    mocks.exportStatement.mockImplementation(async () => { throw new HttpError(404, "STATEMENT_STORE_NOT_FOUND"); });
    const response = await GET(request("missing-store"));
    expect(response.status).toBe(404);
    expect(response.headers.get("content-disposition")).toBeNull();
  });
});
