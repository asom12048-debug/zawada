import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogGalleryView } from "@/components/catalog-gallery-view";
import { CatalogImage } from "@/components/catalog-product-media";
import { CatalogProductOrder } from "@/components/catalog-product-order";
import { CatalogProductShare } from "@/components/catalog-product-share";
import { requireRole } from "@/lib/authorize";
import { catalogGalleryPath } from "@/lib/catalog-gallery-path";
import { prisma } from "@/lib/prisma";
import { storefrontProducts } from "@/lib/storefront";
import "./product-detail.css";

const money = new Intl.NumberFormat("ar-PS-u-nu-latn", { style: "currency", currency: "ILS" });
export default async function ProductDetailPage({ params }: { params: Promise<{ productId: string }> }) {
  const session = await requireRole(["RETAILER"]);
  const { productId } = await params;
  if (!productId || productId.length > 160) notFound();
  const [product] = await storefrontProducts(productId);
  if (!product) notFound();
  const gallery = await prisma.$queryRaw<{ id: string }[]>`SELECT g."id"::text AS "id" FROM "CatalogGalleryImage" g JOIN "Product" p ON p."id" = g."productId" WHERE g."productId" = ${product.id} AND p."isActive" ORDER BY g."sortOrder" NULLS LAST, g."slot"`;
  const photos = [...(product.imageUrl ? [product.imageUrl] : []), ...gallery.map(photo => catalogGalleryPath(photo.id))];
  const current = Number(product.netPrice), original = Number(product.wholesalePrice);
  const discounted = Number(product.discountPercentage) > 0;
  return <section className="store-page catalog-product-detail" aria-labelledby="product-title">
    <nav aria-label="مسار صفحة الصنف"><Link href="/retailer/catalog">رجوع إلى الكتالوج</Link></nav>
    <div className="catalog-detail-grid">
      <div className="card catalog-detail-media">{photos.length ? <CatalogGalleryView photos={photos} name={product.name} width={640} height={420} /> : <p>لا توجد صور لهذا الصنف.</p>}</div>
      <div className="card catalog-detail-info">
        <p>{[product.category, product.productType].filter(Boolean).join(" / ")}</p>
        <h1 id="product-title">{product.name}</h1>
        {product.brand && <div className="catalog-detail-brand">{product.brandImageUrl && <CatalogImage key={product.brandImageUrl} src={product.brandImageUrl} alt="" width={64} height={36} />}<span>{product.brand}</span></div>}
        <p>{product.unitSize} · رمز الصنف: <bdi>{product.sku}</bdi></p>
        {product.description && <section><h2>عن الصنف</h2><p className="catalog-detail-description">{product.description}</p></section>}
        <div className="catalog-detail-prices">
          {discounted && <span className="badge badge-success">خصم <bdi>{product.discountPercentage}%</bdi></span>}
          {discounted && original > current && <span>قبل الخصم: <del><bdi>{money.format(original)}</bdi></del></span>}
          <strong>سعر العلبة: <bdi>{money.format(current)}</bdi></strong>
        </div>
        {Number(product.cashbackPercentage) > 0 && <p>مكافآت <bdi>{product.cashbackPercentage}%</bdi></p>}
        <CatalogProductOrder key={`${session.user.id}:${product.id}`} scope={session.user.id} productId={product.id} />
        <CatalogProductShare key={`share:${product.id}`} productId={product.id} />
      </div>
    </div>
  </section>;
}
