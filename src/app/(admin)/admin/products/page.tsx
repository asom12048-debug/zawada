import Link from "next/link";
import { CatalogProductForm } from "@/components/catalog-product-form";
import { PricingForm } from "@/components/pricing-form";
import { StorefrontProductForm, StorefrontSettingsForm } from "@/components/storefront-admin-forms";
import { DataTable, DataTableShell } from "@/components/ui/forms-tables";
import { EmptyState, PageHeader } from "@/components/ui/workspace-elements";
import { requireRole } from "@/lib/authorize";
import { nis } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { storefrontPresentation, storefrontSettings } from "@/lib/storefront";
import "./catalog-editor.css";

export default async function ProductsPage() {
  const session = await requireRole(["ADMIN", "ACCOUNTANT"]);
  const isAdmin = session.user.role === "ADMIN";
  const [products, settings, presentation] = await Promise.all([
    prisma.product.findMany({ include: { supplier: true }, orderBy: { name: "asc" } }),
    isAdmin ? storefrontSettings() : null,
    isAdmin ? storefrontPresentation() : [],
  ]);
  const byProduct = new Map(presentation.map(row => [row.productId, row]));
  const actions = isAdmin ? (
    <div className="workspace-header-actions">
      <Link className="btn btn-primary" href="/admin/products/new">إضافة صنف +</Link>
      <Link className="btn btn-secondary" href="/admin/products/merchandising">صور ومحتوى الكتالوج</Link>
    </div>
  ) : <span className="badge badge-info">عرض محاسبي</span>;

  return (
    <div className="admin-list-page">
      <PageHeader
        eyebrow="الكتالوج والهوامش"
        title="إدارة الأصناف والعروض"
        description="الخصم المعروض يُحسب من إعدادات التسعير."
        actions={actions}
      />
      {settings && <StorefrontSettingsForm settings={settings} />}
      {products.length ? (
        <DataTableShell label="الأصناف">
          <DataTable>
            <caption>الأصناف والأسعار والحالة</caption>
            <thead>
              <tr>
                <th scope="col">الصنف</th>
                <th scope="col">القسم / النوع</th>
                <th scope="col">الماركة</th>
                <th scope="col">المورد</th>
                <th scope="col">سعر العلبة</th>
                <th scope="col">الحالة</th>
                <th scope="col">الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {products.map(product => {
                const extra = byProduct.get(product.id);
                return (
                  <tr key={product.id}>
                    <th scope="row">{extra?.displayName ?? product.name}<small><bdi>{product.sku}</bdi></small></th>
                    <td>{[product.category, extra?.productType].filter(Boolean).join(" / ")}</td>
                    <td>{product.brand || "غير محددة"}</td>
                    <td>{product.supplier.name}</td>
                    <td><bdi>{nis(product.wholesalePrice)}</bdi></td>
                    <td><span className={`badge ${product.isActive ? "badge-success" : "badge-danger"}`}>{product.isActive ? "نشط" : "متوقف"}</span></td>
                    <td><a href={`#catalog-product-${product.id}`}>{isAdmin ? "تفاصيل وتعديل" : "عرض التفاصيل"}</a></td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        </DataTableShell>
      ) : (
        <EmptyState title="لا توجد منتجات مسجلة" description="أضف أول صنف لبدء إدارة الكتالوج والتسعير." />
      )}
      <div className="product-admin-list">
        {products.map(product => (
          <details className="product-admin-card" id={`catalog-product-${product.id}`} key={product.id}>
            <summary>{product.name} · <bdi>{product.sku}</bdi></summary>
            <div className="product-admin-identity">
              <small>المورد: {product.supplier.name} · {product.unitSize}</small>
              {isAdmin && (
                <>
                  <CatalogProductForm product={{ id: product.id, name: product.name, category: product.category, brand: product.brand, unitSize: product.unitSize, isActive: product.isActive }} />
                  <StorefrontProductForm id={product.id} value={byProduct.get(product.id)} />
                </>
              )}
            </div>
            <PricingForm
              admin={isAdmin}
              p={{ id: product.id, wholesalePrice: product.wholesalePrice.toString(), discountPercentage: product.discountPercentage.toString(), cashbackPercentage: product.cashbackPercentage.toString() }}
            />
          </details>
        ))}
      </div>
    </div>
  );
}
