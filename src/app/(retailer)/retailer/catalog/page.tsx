import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { catalogGalleries } from "@/lib/catalog-gallery";
import { catalogGalleryPath } from "@/lib/catalog-gallery-path";
import { storefrontProducts, storefrontSettings } from "@/lib/storefront";
import { WholesaleCatalog } from "@/components/wholesale-catalog";
import "../wholesale-offers.css";

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const session = await requireRole(["RETAILER"]);
  const { product } = await searchParams;
  const [products, settings, favorites, galleries] = await Promise.all([
    storefrontProducts(), storefrontSettings(),
    prisma.$queryRaw<{ productId: string }[]>`SELECT "productId" FROM "HasadFavorite" WHERE "ownerId" = ${session.user.id}`,
    catalogGalleries(true),
  ]);
  const initialId = typeof product === "string" ? product : undefined;
  const withPhotos = products.map(p => ({ ...p, galleryUrls: (galleries.get(p.id) ?? []).map(catalogGalleryPath) }));
  return <WholesaleCatalog key={`${session.user.id}:${initialId ?? "all"}`} scope={session.user.id} favoriteIds={favorites.map(row => row.productId)} products={withPhotos} title={settings.catalogTitle} initialId={initialId} />;
}
