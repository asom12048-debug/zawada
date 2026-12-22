import { revalidatePath } from "next/cache";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { securityAudit } from "@/lib/security-audit";
import { hasCentPrecision } from "@/lib/money-precision";
import { z } from "zod";

const percentage = z.number().finite().min(0).max(100).refine(value => hasCentPrecision(value), "INVALID_PERCENTAGE_PRECISION");
const schema = z.object({
  wholesalePrice: z.number().finite().positive().max(1_000_000).refine(value => hasCentPrecision(value), "INVALID_MONEY_PRECISION"),
  discountPercentage: percentage,
  cashbackPercentage: percentage,
}).strict().refine(value => value.discountPercentage + value.cashbackPercentage <= 100, "INVALID_TOTAL_INCENTIVE");

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireRole(["ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const { id: rawId } = await params;
    const id = z.string().cuid().parse(rawId);
    const values = schema.parse(await request.json());
    const previous = await prisma.product.findUnique({ where: { id }, select: { id: true, wholesalePrice: true, discountPercentage: true, cashbackPercentage: true } });
    if (!previous) throw new HttpError(404, "PRODUCT_NOT_FOUND");
    const product = await prisma.product.update({ where: { id }, data: values, select: { id: true, wholesalePrice: true, discountPercentage: true, cashbackPercentage: true, updatedAt: true } });
    securityAudit(request, {
      action: "PRODUCT_PRICING_UPDATE", result: "SUCCESS", actorId: session.user.id, actorRole: session.user.role, resourceType: "Product", resourceId: product.id,
      metadata: {
        beforeWholesalePrice: previous.wholesalePrice.toString(), beforeDiscountPercentage: previous.discountPercentage.toString(), beforeCashbackPercentage: previous.cashbackPercentage.toString(),
        afterWholesalePrice: product.wholesalePrice.toString(), afterDiscountPercentage: product.discountPercentage.toString(), afterCashbackPercentage: product.cashbackPercentage.toString(),
      },
    });
    for (const path of ["/admin/products", "/admin/products/merchandising", "/retailer", "/retailer/catalog", "/retailer/cart", "/api/products"]) revalidatePath(path);
    return apiSuccess({ id: product.id, wholesalePrice: product.wholesalePrice.toString(), discountPercentage: product.discountPercentage.toString(), cashbackPercentage: product.cashbackPercentage.toString(), updatedAt: product.updatedAt.toISOString() }, { request });
  } catch (error) { return apiError(error, request); }
}
