import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 25;
export function newOrdersPage(value: unknown) {
 const n = typeof value === "string" && /^[1-9][0-9]{0,3}$/.test(value) ? Number(value) : 1;
 return Math.min(n, 1000);
}

export async function loadAccountantNewOrders(value: unknown) {
 await requireRole(["ADMIN", "ACCOUNTANT"]);
 const page = newOrdersPage(value);
 const rows = await prisma.order.findMany({
  where: { status: { in: ["PENDING_PROCUREMENT", "LOADED_ON_VEHICLE"] } },
  select: { id: true, status: true, createdAt: true, finalPayableCod: true, retailer: { select: { shopName: true } } },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  skip: (page - 1) * PAGE_SIZE,
  take: PAGE_SIZE + 1,
 });
 return { page, rows: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE };
}
