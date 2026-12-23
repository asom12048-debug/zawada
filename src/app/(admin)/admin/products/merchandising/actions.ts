"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/authorize";
import { catalogImageUrl } from "@/lib/catalog-image-url";
import { CATALOG_IMAGE_MAX_BYTES, detectCatalogImage } from "@/lib/catalog-image-upload";
import { prisma } from "@/lib/prisma";
import { createObjectMediaStore, stableMediaKey } from "@/lib/object-media";

const fields = { mode: z.enum(["keep", "link", "upload", "remove"]), imageUrl: z.string().trim().max(2048).optional() };
const productFields = z.object({ id: z.string().min(1).max(160), description: z.string().trim().max(1000), ...fields });
const brandFields = z.object({ brand: z.string().min(1).max(100), ...fields });
type State = { ok: boolean; message: string };
const error = (message: string): State => ({ ok: false, message });
function refresh() { for (const path of ["/admin/products/merchandising", "/retailer", "/retailer/catalog"]) revalidatePath(path); }

async function imageChange(form: FormData, mode: z.infer<typeof productFields>["mode"], link: string | undefined, kind: "product" | "brand", key: string) {
  if (mode === "link") {
    const url = catalogImageUrl(link ?? "");
    return url ? { url, bytes: null, mime: null } : { error: "أدخل رابط HTTPS مباشرًا للصورة من دون بيانات دخول." };
  }
  if (mode !== "upload") return { url: null, bytes: null, mime: null };
  const file = form.get("imageFile");
  if (!file || typeof file === "string" || !file.size || file.size > CATALOG_IMAGE_MAX_BYTES) return { error: "اختر صورة لا يتجاوز حجمها 750 كيلوبايت." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectCatalogImage(bytes);
  if (!mime || (file.type && file.type !== mime)) return { error: "صيغة الملف غير مدعومة. استخدم JPG أو PNG أو WebP." };
  const store = createObjectMediaStore();
  if (store) await store.put(stableMediaKey(kind, key), bytes, mime);
  const query = new URLSearchParams({ kind, key, v: randomUUID() });
  return { url: `/api/catalog-media?${query}`, bytes, mime };
}

export async function saveProductMerchandising(_state: State, form: FormData): Promise<State> {
  await requireRole(["ADMIN"]);
  const parsed = productFields.safeParse(Object.fromEntries(form));
  if (!parsed.success) return error("تحقق من طول الوصف وبيانات الصورة.");
  const { id, description, imageUrl, mode } = parsed.data;
  try {
    const image = await imageChange(form, mode, imageUrl, "product", id);
    if (image.error) return error(image.error);
    if (mode === "keep") await prisma.$executeRaw`INSERT INTO "StorefrontProduct" ("productId", "description") VALUES (${id}, ${description || null}) ON CONFLICT ("productId") DO UPDATE SET "description" = EXCLUDED."description"`;
    else await prisma.$executeRaw`INSERT INTO "StorefrontProduct" ("productId", "description", "imageUrl", "imageBytes", "imageMime") VALUES (${id}, ${description || null}, ${image.url}, ${image.bytes}, ${image.mime}) ON CONFLICT ("productId") DO UPDATE SET "description" = EXCLUDED."description", "imageUrl" = EXCLUDED."imageUrl", "imageBytes" = EXCLUDED."imageBytes", "imageMime" = EXCLUDED."imageMime"`;
  } catch { return error("تعذر الحفظ. تحقق من أن الصنف ما زال موجودًا."); }
  refresh();
  return { ok: true, message: "تم حفظ وصف الصنف وإعداد صورته." };
}

export async function saveBrandMerchandising(_state: State, form: FormData): Promise<State> {
  await requireRole(["ADMIN"]);
  const parsed = brandFields.safeParse(Object.fromEntries(form));
  if (!parsed.success) return error("تحقق من اسم الماركة وبيانات الصورة.");
  const { brand, imageUrl, mode } = parsed.data;
  try {
    if (!(await prisma.product.findFirst({ where: { brand }, select: { id: true } }))) return error("اختر ماركة مرتبطة بصنف موجود.");
    const image = await imageChange(form, mode, imageUrl, "brand", brand);
    if (image.error) return error(image.error);
    if (image.url) await prisma.$executeRaw`INSERT INTO "StorefrontBrandMedia" ("brand", "imageUrl", "imageBytes", "imageMime") VALUES (${brand}, ${image.url}, ${image.bytes}, ${image.mime}) ON CONFLICT ("brand") DO UPDATE SET "imageUrl" = EXCLUDED."imageUrl", "imageBytes" = EXCLUDED."imageBytes", "imageMime" = EXCLUDED."imageMime"`;
    else if (mode === "remove") await prisma.$executeRaw`DELETE FROM "StorefrontBrandMedia" WHERE "brand" = ${brand}`;
  } catch { return error("تعذر حفظ صورة الماركة."); }
  refresh();
  return { ok: true, message: "تم حفظ إعداد صورة الماركة." };
}
