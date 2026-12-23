"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/authorize";
import { CATALOG_GALLERY_LIMIT, isCatalogGalleryId } from "@/lib/catalog-gallery-path";
import { CATALOG_IMAGE_MAX_BYTES, detectCatalogImage } from "@/lib/catalog-image-upload";
import { prisma } from "@/lib/prisma";
import { createObjectMediaStore, stableMediaKey } from "@/lib/object-media";

type Result = { ok: true; id: string } | { ok: false; message: string };
const fail = (message: string): Result => ({ ok: false, message });
function refresh() {
  revalidatePath("/admin/products/merchandising");
  revalidatePath("/retailer/catalog");
}
export async function addGalleryImage(productId: string, form: FormData): Promise<Result> {
  await requireRole(["ADMIN"]);
  const file = form.get("imageFile");
  if (typeof productId !== "string" || !productId || productId.length > 160 || !file || typeof file === "string" || !file.size || file.size > CATALOG_IMAGE_MAX_BYTES) return fail("اختر صورة لا تتجاوز 750 كيلوبايت بعد التعديل.");
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectCatalogImage(bytes);
    if (!mime || (file.type && file.type !== mime)) return fail("استخدم صورة JPG أو PNG أو WebP صالحة.");
    const id = randomUUID();
    const inserted = await prisma.$transaction(async tx => {
      const product = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR UPDATE`;
      if (!product.length) return 0;
      return tx.$executeRaw`INSERT INTO "CatalogGalleryImage" ("id", "productId", "slot", "bytes", "mime") SELECT ${id}::uuid, ${productId}, s.slot, ${bytes}, ${mime} FROM generate_series(1, ${CATALOG_GALLERY_LIMIT}::int) AS s(slot) WHERE NOT EXISTS (SELECT 1 FROM "CatalogGalleryImage" g WHERE g."productId" = ${productId} AND g."slot" = s.slot) ORDER BY s.slot LIMIT 1 ON CONFLICT ("productId", "slot") DO NOTHING`;
    });
    if (inserted !== 1) return fail("ما في مساحة إضافية في المعرض، أو الصنف لم يعد موجودًا.");
    const store = createObjectMediaStore();
    if (store) {
      try { await store.put(stableMediaKey("gallery", `${productId}-${id}`), bytes, mime); }
      catch { /* Keep the verified PostgreSQL copy until the migration job confirms the object. */ }
    }
    refresh();
    return { ok: true, id };
  } catch { return fail("تعذّر حفظ الصورة. حاول مرة ثانية."); }
}
export async function removeGalleryImage(productId: string, id: string): Promise<Result> {
  await requireRole(["ADMIN"]);
  if (typeof productId !== "string" || !productId || productId.length > 160 || typeof id !== "string" || !isCatalogGalleryId(id)) return fail("الصورة غير صالحة.");
  try {
    const deleted = await prisma.$executeRaw`DELETE FROM "CatalogGalleryImage" WHERE "productId" = ${productId} AND "id" = ${id}::uuid`;
    if (deleted !== 1) return fail("الصورة غير موجودة في هذا المعرض.");
    const store = createObjectMediaStore();
    if (store) {
      try { await store.delete(stableMediaKey("gallery", `${productId}-${id}`)); }
      catch { /* PostgreSQL deletion is authoritative; object cleanup is resumable by migration. */ }
    }
    refresh();
    return { ok: true, id };
  } catch { return fail("تعذّر حذف الصورة."); }
}
