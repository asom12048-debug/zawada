import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findMany: db.findMany } } }));
import { listOrdersInRepository } from "../src/modules/orders/infrastructure/order-repository";

beforeEach(() => { db.findMany.mockReset(); db.findMany.mockResolvedValue([]); });

describe("retailer order tenant isolation", () => {
  it.each(["retailer-A", "retailer-B"])("scopes %s order queries to the authenticated owner", async (ownerId) => {
    await listOrdersInRepository("RETAILER", ownerId);
    expect(db.findMany).toHaveBeenCalledTimes(1);
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { retailer: { ownerId } },
      take: 50,
      select: expect.any(Object),
    }));
  });

  it("never substitutes another retailer's owner ID in the query", async () => {
    await listOrdersInRepository("RETAILER", "retailer-A");
    const first = db.findMany.mock.calls[0][0];
    await listOrdersInRepository("RETAILER", "retailer-B");
    const second = db.findMany.mock.calls[1][0];
    expect(first.where).toEqual({ retailer: { ownerId: "retailer-A" } });
    expect(second.where).toEqual({ retailer: { ownerId: "retailer-B" } });
    expect(first.where).not.toEqual(second.where);
  });

  it("keeps cross-retailer listing explicitly limited to the admin role", async () => {
    await listOrdersInRepository("ADMIN", "admin-user");
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
  });
});
