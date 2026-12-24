import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import type { ShopDashboardParams } from "@/lib/field-shop-dashboard";

export const DEMAND_PAGE_SIZE = 25;
export const DEMAND_EXPORT_LIMIT = 5000;
const deliveredStatuses = ["DELIVERED_PAID", "DELIVERED_CREDIT"] as const;
export function demandFilters(params: ShopDashboardParams) {
 const text = (value: string | string[] | undefined, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
 const page = text(params.page, 8);
 return { least: params.sort === "least", page: /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1, category: text(params.category, 160), q: text(params.q, 120), agent: text(params.agent, 160) };
}
type ShopDemand = { id: string; name: string; category: string; orders: bigint; totalSales: string };
type ProductDemand = { id: string; name: string; category: string; sku: string; unitSize: string; units: bigint; orders: bigint };

export async function loadShopDemand(params: ShopDashboardParams, mode: "page" | "export" = "page") {
 await requireRole(["ADMIN"]);
 const filters = demandFilters(params);
 const limit = mode === "export" ? DEMAND_EXPORT_LIMIT : DEMAND_PAGE_SIZE;
 const offset = mode === "export" ? 0 : (filters.page - 1) * DEMAND_PAGE_SIZE;
 const [agents, rows] = await Promise.all([
  mode === "export" ? [] : prisma.$queryRaw<{ id: string; name: string }[]>`SELECT u."id", u."name" FROM "ShopFieldAgent" a JOIN "User" u ON u."id" = a."userId" ORDER BY u."name", u."id"`,
  prisma.$queryRaw<ShopDemand[]>`
   WITH demand AS (
    SELECT s."id", s."shopName" AS name, u."name" AS category, COUNT(o."id") AS orders,
     COALESCE(SUM(o."finalPayableCod") FILTER (WHERE o."status" IN ('DELIVERED_PAID', 'DELIVERED_CREDIT')), 0.00)::text AS "totalSales"
    FROM "ShopFieldEnrollment" e JOIN "RetailerStore" s ON s."id" = e."storeId" JOIN "User" u ON u."id" = e."agentId"
    LEFT JOIN "Order" o ON o."retailerId" = s."id" AND o."status" NOT IN ('POSTPONED_CLOSED', 'CANCELLED')
    WHERE (${filters.agent} = '' OR e."agentId" = ${filters.agent}) AND strpos(lower(s."shopName"), lower(${filters.q})) > 0
    GROUP BY s."id", u."name"
   ) SELECT * FROM demand ORDER BY CASE WHEN ${filters.least} THEN orders ELSE -orders END, name, "id"
   LIMIT ${limit + 1}::int OFFSET ${offset}::int`,
 ]);
 return { filters, agents, rows: rows.slice(0, limit), hasNext: rows.length > limit };
}

export async function loadProductDemand(params: ShopDashboardParams, mode: "page" | "export" = "page") {
 await requireRole(["ADMIN"]);
 const filters = demandFilters(params);
 const limit = mode === "export" ? DEMAND_EXPORT_LIMIT : DEMAND_PAGE_SIZE;
 const offset = mode === "export" ? 0 : (filters.page - 1) * DEMAND_PAGE_SIZE;
 const [categories, rows] = await Promise.all([
  mode === "export" ? [] : prisma.product.findMany({ where: { isActive: true }, distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } }),
  prisma.$queryRaw<ProductDemand[]>`
   WITH demand AS (
    SELECT p."id", p."name", p."category", p."sku", p."unitSize",
     COALESCE(SUM(i."quantity") FILTER (WHERE o."id" IS NOT NULL), 0::bigint) AS units, COUNT(DISTINCT o."id") AS orders
    FROM "Product" p LEFT JOIN "OrderItem" i ON i."productId" = p."id"
    LEFT JOIN "Order" o ON o."id" = i."orderId" AND o."status" NOT IN ('POSTPONED_CLOSED', 'CANCELLED')
    WHERE p."isActive" AND (${filters.category} = '' OR p."category" = ${filters.category})
      AND strpos(lower(concat_ws(' ', p."name", p."sku")), lower(${filters.q})) > 0
    GROUP BY p."id"
   ) SELECT * FROM demand ORDER BY CASE WHEN ${filters.least} THEN units ELSE -units END, name, "id"
   LIMIT ${limit + 1}::int OFFSET ${offset}::int`,
 ]);
 return { filters, categories, rows: rows.slice(0, limit), hasNext: rows.length > limit };
}

type ShopProfile = { name: string; merchant: string; phone: string | null; agent: string; city: string; zone: string; address: string | null; latitude: number | null; longitude: number | null; createdAt: Date; activatedAt: Date | null; isActive: boolean };
export async function loadAdminShopProfile(id: string, page: number) {
 await requireRole(["ADMIN"]);
 if (!id || id.length > 160) return null;
 const [shop] = await prisma.$queryRaw<ShopProfile[]>`
  SELECT s."shopName" AS name, u."name" AS merchant, u."phone", a."name" AS agent, s."city", s."zone", s."address", s."isActive", p."latitude", p."longitude", e."createdAt", e."activatedAt"
  FROM "ShopFieldEnrollment" e JOIN "RetailerStore" s ON s."id" = e."storeId" JOIN "User" u ON u."id" = s."ownerId"
  JOIN "User" a ON a."id" = e."agentId" LEFT JOIN "RetailerPhoneAccount" p ON p."userId" = u."id" WHERE s."id" = ${id}`;
 if (!shop) return null;
 const [orders, total, sales] = await Promise.all([
  prisma.order.findMany({ where: { retailerId: id }, select: { id: true, status: true, createdAt: true, finalPayableCod: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: DEMAND_PAGE_SIZE + 1, skip: (page - 1) * DEMAND_PAGE_SIZE }),
  prisma.order.count({ where: { retailerId: id } }),
  prisma.order.aggregate({ where: { retailerId: id, status: { in: [...deliveredStatuses] } }, _sum: { finalPayableCod: true } }),
 ]);
 return { shop, orders: orders.slice(0, DEMAND_PAGE_SIZE), total, totalSales: sales._sum.finalPayableCod?.toFixed(2) ?? "0.00", hasNext: orders.length > DEMAND_PAGE_SIZE };
}
