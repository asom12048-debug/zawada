import { apiSuccess } from "@/lib/api-response";
import { apiError, requireRole } from "@/lib/authorize";
import { netPrice } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { storefrontPresentation } from "@/lib/storefront";

const productSelect = {
  id: true,
  name: true,
  category: true,
  brand: true,
  sku: true,
  unitSize: true,
  wholesalePrice: true,
  discountPercentage: true,
  cashbackPercentage: true,
} as const;

export async function GET(request: Request) {
  try {
    // The anonymous catalog fixture exists only in the isolated Playwright harness.
    // Production callers must hold a retailer session even if middleware is bypassed.
    if (process.env.NODE_ENV === "production" || process.env.PLAYWRIGHT_E2E !== "1") await requireRole(["RETAILER"]);
    const [rows, labels] = await Promise.all([
      prisma.product.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: productSelect }),
      storefrontPresentation(),
    ]);
    const map = new Map(labels.map(label => [label.productId, label]));
    const products = rows.map(product => ({
      id: product.id,
      name: map.get(product.id)?.displayName ?? product.name,
      category: product.category,
      productType: map.get(product.id)?.productType ?? null,
      brand: product.brand,
      sku: product.sku,
      unitSize: product.unitSize,
      wholesalePrice: product.wholesalePrice.toString(),
      discountPercentage: product.discountPercentage.toString(),
      cashbackPercentage: product.cashbackPercentage.toString(),
      netPrice: netPrice(product.wholesalePrice, product.discountPercentage).toString(),
    }));
    return apiSuccess(products, { request });
  } catch (error) {
    return apiError(error, request);
  }
}
