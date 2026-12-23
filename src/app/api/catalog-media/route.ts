import { requireRole } from "@/lib/authorize";
import { CATALOG_IMAGE_TYPES } from "@/lib/catalog-image-upload";
import { imageResponse, missingImage } from "@/lib/image-response";
import { prisma } from "@/lib/prisma";
import { createObjectMediaStore, stableMediaKey } from "@/lib/object-media";

export const runtime = "nodejs";
type Media = { imageBytes: Uint8Array; imageMime: (typeof CATALOG_IMAGE_TYPES)[number] };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind"), key = searchParams.get("key");
  if (!key || (kind !== "product" && kind !== "brand") || key.length > (kind === "product" ? 160 : 100)) return missingImage(request);
  let session;
  try { session = await requireRole(["ADMIN", "RETAILER"]); } catch { return missingImage(request); }
  const admin = session.user.role === "ADMIN";
  const [media] = kind === "product"
    ? await prisma.$queryRaw<Media[]>`SELECT s."imageBytes", s."imageMime" FROM "StorefrontProduct" s JOIN "Product" p ON p."id" = s."productId" WHERE p."id" = ${key} AND (p."isActive" OR ${admin}) AND s."imageBytes" IS NOT NULL`
    : await prisma.$queryRaw<Media[]>`SELECT s."imageBytes", s."imageMime" FROM "StorefrontBrandMedia" s WHERE s."brand" = ${key} AND s."imageBytes" IS NOT NULL AND (${admin} OR EXISTS (SELECT 1 FROM "Product" p WHERE p."brand" = s."brand" AND p."isActive"))`;
  if (!media || !CATALOG_IMAGE_TYPES.includes(media.imageMime)) return missingImage(request);
  const store = createObjectMediaStore();
  if (store) {
    const objectKey = stableMediaKey(kind === "product" ? "product" : "brand", key);
    const object = await store.get(objectKey);
    if (object && CATALOG_IMAGE_TYPES.includes(object.mime as (typeof CATALOG_IMAGE_TYPES)[number])) {
      return imageResponse(request, object.bytes, object.mime);
    }
  }
  return imageResponse(request, media.imageBytes, media.imageMime);
}
