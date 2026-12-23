import { prisma } from "../src/lib/prisma";
import { CATALOG_IMAGE_TYPES } from "../src/lib/catalog-image-upload";
import { createObjectMediaStore, mediaChecksum, stableMediaKey } from "../src/lib/object-media";

type Count = { migrated: number; verified: number; skipped: number; failed: number };

async function verifyObject(store: NonNullable<ReturnType<typeof createObjectMediaStore>>, key: string, bytes: Uint8Array, mime: string) {
  await store.put(key, bytes, mime);
  const object = await store.get(key);
  if (!object || object.mime !== mime || mediaChecksum(bytes) !== object.checksum) {
    throw new Error(`OBJECT_MEDIA_VERIFY_FAILED:${key}`);
  }
}

async function main() {
  const store = createObjectMediaStore();
  if (!store) throw new Error("OBJECT_MEDIA_ROOT is required");
  const dryRun = process.argv.includes("--dry-run");
  const count: Count = { migrated: 0, verified: 0, skipped: 0, failed: 0 };

  const productRows = await prisma.$queryRaw<{ productId: string; bytes: Uint8Array; mime: string }[]>`
    SELECT "productId", "imageBytes" AS "bytes", "imageMime" AS "mime"
    FROM "StorefrontProduct"
    WHERE "imageBytes" IS NOT NULL AND "imageMime" IS NOT NULL`;
  for (const row of productRows) {
    try {
      if (!CATALOG_IMAGE_TYPES.includes(row.mime as (typeof CATALOG_IMAGE_TYPES)[number])) throw new Error("INVALID_MIME");
      const bytes = new Uint8Array(row.bytes);
      const key = stableMediaKey("product", row.productId);
      if (dryRun) count.skipped++;
      else { await verifyObject(store, key, bytes, row.mime); count.migrated++; count.verified++; }
    } catch { count.failed++; }
  }

  const brandRows = await prisma.$queryRaw<{ brand: string; bytes: Uint8Array; mime: string }[]>`
    SELECT "brand", "imageBytes" AS "bytes", "imageMime" AS "mime"
    FROM "StorefrontBrandMedia"
    WHERE "imageBytes" IS NOT NULL AND "imageMime" IS NOT NULL`;
  for (const row of brandRows) {
    try {
      if (!CATALOG_IMAGE_TYPES.includes(row.mime as (typeof CATALOG_IMAGE_TYPES)[number])) throw new Error("INVALID_MIME");
      const bytes = new Uint8Array(row.bytes);
      const key = stableMediaKey("brand", row.brand);
      if (dryRun) count.skipped++;
      else { await verifyObject(store, key, bytes, row.mime); count.migrated++; count.verified++; }
    } catch { count.failed++; }
  }

  const galleryRows = await prisma.$queryRaw<{ id: string; productId: string; bytes: Uint8Array; mime: string }[]>`
    SELECT "id"::text AS "id", "productId", "bytes", "mime"
    FROM "CatalogGalleryImage"`;
  for (const row of galleryRows) {
    try {
      if (!CATALOG_IMAGE_TYPES.includes(row.mime as (typeof CATALOG_IMAGE_TYPES)[number])) throw new Error("INVALID_MIME");
      const bytes = new Uint8Array(row.bytes);
      const key = stableMediaKey("gallery", `${row.productId}-${row.id}`);
      if (dryRun) count.skipped++;
      else { await verifyObject(store, key, bytes, row.mime); count.migrated++; count.verified++; }
    } catch { count.failed++; }
  }

  const fieldRows = await prisma.$queryRaw<{ storeId: string; photo: Uint8Array; mime: string }[]>`
    SELECT "storeId", "photo", "mime"
    FROM "ShopFieldEnrollment"`;
  for (const row of fieldRows) {
    try {
      if (!CATALOG_IMAGE_TYPES.includes(row.mime as (typeof CATALOG_IMAGE_TYPES)[number])) throw new Error("INVALID_MIME");
      const bytes = new Uint8Array(row.photo);
      const key = stableMediaKey("field-shop", row.storeId);
      if (dryRun) count.skipped++;
      else { await verifyObject(store, key, bytes, row.mime); count.migrated++; count.verified++; }
    } catch { count.failed++; }
  }

  console.log(JSON.stringify({ dryRun, ...count }));
  await prisma.$disconnect();
  if (count.failed > 0) process.exitCode = 1;
}

void main();
