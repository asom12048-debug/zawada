import { describe, expect, it, vi, beforeEach } from "vitest";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findMany } } }));

import { listOrdersInRepository } from "@/modules/orders/infrastructure/order-repository";

describe("two-retailer order isolation", () => {
  beforeEach(() => findMany.mockReset());

  it("scopes retailer A and retailer B to their respective owner IDs", async () => {
    findMany.mockResolvedValue([]);
    await listOrdersInRepository("RETAILER", "retailer-a");
    await listOrdersInRepository("RETAILER", "retailer-b");
    expect(findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { retailer: { ownerId: "retailer-a" } } }));
    expect(findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { retailer: { ownerId: "retailer-b" } } }));
  });

  it("does not expose an unscoped query to a retailer", async () => {
    findMany.mockResolvedValue([]);
    await listOrdersInRepository("RETAILER", "retailer-a");
    expect(findMany.mock.calls[0][0].where).not.toEqual({});
  });
});
