import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "./helpers/test-request";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), query: vi.fn(), dashboard: vi.fn(), totals: vi.fn() }));
vi.mock("@/lib/authorize", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/authorize")>();
  return { ...original, requireRole: mocks.requireRole };
});
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query } }));
vi.mock("@/lib/field-shop-dashboard", () => ({ loadFieldShopDashboard: mocks.dashboard, SHOP_EXPORT_LIMIT: 5000 }));
vi.mock("@/lib/field-shop-summary", () => ({ loadAgentShopTotals: mocks.totals }));
import { GET as photo } from "../src/app/api/field-shop-photo/[id]/route";
import { GET as gallery } from "../src/app/api/catalog-gallery/[id]/route";
import { GET as exportShops } from "../src/app/api/field-shops/export/route";
import { GET as exportSummary } from "../src/app/api/field-shops/summary/export/route";
import { HttpError } from "@/lib/authorize";

beforeEach(() => { mocks.requireRole.mockReset(); mocks.query.mockReset(); mocks.dashboard.mockReset(); mocks.totals.mockReset(); });

describe("image and export API authorization boundaries", () => {
  it("does not query a shop's private enrollment photo when the actor is not admin", async () => {
    mocks.requireRole.mockRejectedValueOnce(new HttpError(403, "FORBIDDEN"));
    const response = await photo(new Request(testRequest("/api/field-shop-photo/other-store")), { params: Promise.resolve({ id: "other-store" }) });
    expect(response.status).not.toBe(200);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.requireRole).toHaveBeenCalledWith(["ADMIN"]);
  });

  it("does not query catalog gallery images without an authorized session", async () => {
    mocks.requireRole.mockRejectedValueOnce(new HttpError(403, "FORBIDDEN"));
    const response = await gallery(new Request(testRequest("/api/catalog-gallery/00000000-0000-4000-8000-000000000001")), { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }) });
    expect(response.status).not.toBe(200);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("rejects an agent's attempt to request the admin shop export", async () => {
    mocks.dashboard.mockRejectedValueOnce(new HttpError(403, "FORBIDDEN"));
    const response = await exportShops(new Request(testRequest("/api/field-shops/export?audience=admin")));
    expect(response.status).toBe(403);
    expect(mocks.dashboard).toHaveBeenCalledWith("admin", expect.any(Object), "export");
  });

  it("rejects an export when the agent has no authorized report scope", async () => {
    mocks.dashboard.mockResolvedValueOnce(null);
    const response = await exportShops(new Request(testRequest("/api/field-shops/export?audience=agent&agent=other-agent")));
    expect(response.status).toBe(403);
  });

  it("blocks summary export if the admin-only service denies access", async () => {
    mocks.totals.mockRejectedValueOnce(new HttpError(403, "FORBIDDEN"));
    const response = await exportSummary();
    expect(response.status).toBe(403);
  });
});
