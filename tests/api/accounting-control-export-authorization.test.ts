import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ load: vi.fn(), rows: vi.fn() }));
vi.mock("@/lib/accounting-control", () => ({ loadAccountingControl: mocks.load, accountingControlRows: mocks.rows }));
import { GET } from "@/app/api/accountant/control-export/route";

beforeEach(() => { mocks.load.mockReset(); mocks.rows.mockReset(); });

describe("accounting control CSV handler authorization", () => {
  it.each([401, 403])("does not emit CSV when downstream authorization returns %i", async status => {
    const { HttpError } = await import("@/lib/authorize");
    mocks.load.mockRejectedValue(new HttpError(status, "FORBIDDEN"));
    const response = await GET(new Request(testRequest("/api/accountant/control-export")));
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(mocks.rows).not.toHaveBeenCalled();
  });

  it("refuses truncated exports instead of emitting partial CSV", async () => {
    mocks.load.mockResolvedValue({ hasNext: true, view: "balances", rows: [] });
    const response = await GET(new Request(testRequest("/api/accountant/control-export")));
    expect(response.status).toBe(422);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(mocks.rows).not.toHaveBeenCalled();
  });
});
