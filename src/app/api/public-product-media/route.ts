import { isCatalogGalleryId } from "@/lib/catalog-gallery-path";
import { CATALOG_IMAGE_TYPES } from "@/lib/catalog-image-upload";
import { imageResponse, missingImage } from "@/lib/image-response";
import { prisma } from "@/lib/prisma";
import { createObjectMediaStore, stableMediaKey } from "@/lib/object-media";

export const runtime = "nodejs";
type ImageRow = { bytes: Uint8Array; mime: (typeof CATALOG_IMAGE_TYPES)[number] };

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const id = query.get("id"), kind = query.get("kind"), photo = query.get("photo");
  if (!id || id.length > 160) return missingImage(request);
  const store = createObjectMediaStore();
  if (store) {
    const key = kind === "gallery" && photo && isCatalogGalleryId(photo)
      ? stableMediaKey("gallery", `${id}-${photo}`)
      : kind === "cover"
        ? stableMediaKey("product", id)
        : kind === "brand"
          ? await (async () => {
              const [brand] = await prisma.$queryRaw<{ brand: string | null }[]>`
                SELECT "brand" FROM "Product" WHERE "id" = ${id} AND "isActive" LIMIT 1`;
              return brand?.brand ? stableMediaKey("brand", brand.brand) : null;
            })()
          : null;
    if (key) {
      const object = await store.get(key);
      if (object && CATALOG_IMAGE_TYPES.includes(object.mime as (typeof CATALOG_IMAGE_TYPES)[number])) {
        return imageResponse(request, object.bytes, object.mime, "no-store");
      }
    }
  }
  let rows: ImageRow[];
  if (kind === "cover") rows = await prisma.$queryRaw<ImageRow[]>`SELECT s."imageBytes" AS "bytes", s."imageMime" AS "mime" FROM "StorefrontProduct" s JOIN "Product" p ON p."id" = s."productId" WHERE p."id" = ${id} AND p."isActive" AND s."imageBytes" IS NOT NULL`;
  else if (kind === "brand") rows = await prisma.$queryRaw<ImageRow[]>`SELECT m."imageBytes" AS "bytes", m."imageMime" AS "mime" FROM "StorefrontBrandMedia" m JOIN "Product" p ON p."brand" = m."brand" WHERE p."id" = ${id} AND p."isActive" AND m."imageBytes" IS NOT NULL`;
  else if (kind === "gallery" && photo && isCatalogGalleryId(photo)) rows = await prisma.$queryRaw<ImageRow[]>`SELECT g."bytes", g."mime" FROM "CatalogGalleryImage" g JOIN "Product" p ON p."id" = g."productId" WHERE p."id" = ${id} AND p."isActive" AND g."id" = ${photo}::uuid`;
  else return missingImage(request);
  const [row] = rows;
  if (!row || !CATALOG_IMAGE_TYPES.includes(row.mime)) return missingImage(request);
  return imageResponse(request, row.bytes, row.mime, "no-store");
}
