import { requireRole } from "@/lib/authorize";
import { CATALOG_IMAGE_TYPES } from "@/lib/catalog-image-upload";
import { imageResponse, missingImage } from "@/lib/image-response";
import { prisma } from "@/lib/prisma";
import { createObjectMediaStore, stableMediaKey } from "@/lib/object-media";

export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const { id } = await params;
 if (!id || id.length > 160) return missingImage(request);
 try { await requireRole(["ADMIN"]); } catch { return missingImage(request); }
 const store = createObjectMediaStore();
 if (store) {
  const object = await store.get(stableMediaKey("field-shop", id));
  if (object && CATALOG_IMAGE_TYPES.includes(object.mime as (typeof CATALOG_IMAGE_TYPES)[number])) {
   return imageResponse(request, object.bytes, object.mime);
  }
 }
 const [row] = await prisma.$queryRaw<{ photo: Uint8Array; mime: (typeof CATALOG_IMAGE_TYPES)[number] }[]>`SELECT "photo", "mime" FROM "ShopFieldEnrollment" WHERE "storeId" = ${id}`;
 if (!row || !CATALOG_IMAGE_TYPES.includes(row.mime)) return missingImage(request);
 return imageResponse(request, row.photo, row.mime);
}
