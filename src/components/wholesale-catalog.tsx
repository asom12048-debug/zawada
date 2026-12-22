"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { MAX_CART_QUANTITY } from "@/lib/cart";
import { catalogChoices, catalogMatches } from "@/lib/catalog-facets";
import { catalogProductPath } from "@/lib/catalog-product-path";
import { changeCatalogFavorite } from "@/lib/hasad-catalog-favorite-action";
import { CatalogImage } from "./catalog-product-media";
import { CatalogGalleryView } from "./catalog-gallery-view";
import { BoxIcon } from "./ui/icons";
import { QuantityStepper } from "./ui/quantity-stepper";
import { CartBar } from "./cart-bar";
import { useRetailerCart } from "./use-retailer-cart";
import "./hasad-catalog.css";

type Product = { id: string; name: string; category: string; productType: string | null; brand: string | null; sku: string; unitSize: string; netPrice: string; wholesalePrice?: string; discountPercentage: string; cashbackPercentage: string; description?: string | null; imageUrl?: string | null; brandImageUrl?: string | null; galleryUrls?: string[] };
const money = new Intl.NumberFormat("ar-PS-u-nu-latn", { style: "currency", currency: "ILS" });
export function WholesaleCatalog({ products, title, initialId, favoriteIds }: { products: Product[]; title: string; initialId?: string; favoriteIds: string[] }) {
  const initial = products.find(p => p.id === initialId);
  const [category, setCategory] = useState(initial?.category ?? ""); const [type, setType] = useState(initial?.productType ?? ""); const [brand, setBrand] = useState(initial?.brand ?? ""); const [query, setQuery] = useState(initial?.sku ?? ""); const [sort, setSort] = useState("");
  const { cart: counts, error: cartError, setQuantity: saveQuantity } = useRetailerCart(); const [showFilters, setShowFilters] = useState(Boolean(initial)); const [onlyFavorites, setOnlyFavorites] = useState(false); const [status, setStatus] = useState(""); const [favoriteError, setFavoriteError] = useState(""); const [favoritePending, startFavoriteTransition] = useTransition();
  const favorites = new Set(favoriteIds);
  const { categories, types, brands } = catalogChoices(products, category, type);
  const rows = catalogMatches(products, { category, type, brand, query }).filter(p => !onlyFavorites || favorites.has(p.id));
  if (sort) rows.sort((a,b) => (Number(a.netPrice) - Number(b.netPrice)) * (sort === "low" ? 1 : -1));
  const activeFilters = [type, brand, sort].filter(Boolean).length;
  function setQuantity(product: Product, value: number) { saveQuantity(product.id, value); setStatus(`تم تحديث كمية ${product.name}.`); }
  function resetFilters() { setCategory(""); setType(""); setBrand(""); setQuery(""); setSort(""); setOnlyFavorites(false); }
  function toggleFavorite(product: Product) { if (favoritePending) return; setFavoriteError(""); startFavoriteTransition(async () => { try { await changeCatalogFavorite(product.id, !favorites.has(product.id)); } catch { setFavoriteError("تعذر تحديث مفضّلة الحساب. حاول مرة ثانية."); } }); }
  return <section className="store-page wholesale-catalog hasad-catalog" aria-labelledby="browse-title">
    <div className="section-header"><div><h1 id="browse-title">{title}</h1></div></div>
    <div className="catalog-search"><input type="search" aria-label="بحث" value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث: اسم، ماركة، رمز" /><button type="button" className="btn btn-secondary" aria-expanded={showFilters} aria-controls="catalog-filters" onClick={() => setShowFilters(value => !value)}>فلترة{activeFilters ? ` (${activeFilters})` : ""}</button></div>
    <div className="catalog-categories" role="group" aria-label="الأقسام">{["", ...categories].map(c => <button key={c} className={category === c ? "btn btn-primary" : "btn btn-secondary"} type="button" aria-pressed={category === c} onClick={() => { setCategory(c); setType(""); setBrand(""); }}>{c || "الكل"}</button>)}</div>
    {showFilters && <div id="catalog-filters" className="wholesale-filters"><label>النوع<select value={type} onChange={e => { setType(e.target.value); setBrand(""); }}><option value="">كل الأنواع</option>{types.map(t => <option key={t}>{t}</option>)}</select></label><label>الماركة<select value={brand} onChange={e => setBrand(e.target.value)}><option value="">كل الماركات</option>{brands.map(b => <option key={b}>{b}</option>)}</select></label><label>الترتيب<select value={sort} onChange={e => setSort(e.target.value)}><option value="">الترتيب المقترح</option><option value="low">الأقل سعرًا</option><option value="high">الأعلى سعرًا</option></select></label></div>}
    <div>
      <div className="hasad-catalog-tools"><p aria-live="polite"><strong>{rows.length.toLocaleString("ar-PS-u-nu-latn")}</strong> صنف متاح</p><button type="button" className="btn btn-secondary" aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(value => !value)}>المفضلة فقط</button></div><p className="sr-only" role="status">{status}</p>{cartError && <p className="inline-alert danger" role="alert">{cartError}</p>}{favoriteError && <p className="inline-alert danger" role="alert">{favoriteError}</p>}
      {rows.length ? <div className="product-grid">{rows.map(p => { const qty = counts[p.id] ?? 0; const favorite = favorites.has(p.id); const base = Number(p.wholesalePrice), current = Number(p.netPrice); const discounted = Number(p.discountPercentage) > 0; const detailPath = catalogProductPath(p.id); return <article className="product-card" key={p.id}>
          <div className="product-visual"><button type="button" className="hasad-favorite" aria-pressed={favorite} aria-label={`المفضلة: ${p.name}`} disabled={favoritePending} onClick={() => toggleFavorite(p)}>{favorite ? "♥" : "♡"}</button><span>{p.brand || p.category}</span>{discounted && <span className="badge badge-success">خصم {p.discountPercentage}%</span>}</div>
          {p.imageUrl || p.galleryUrls?.length ? <CatalogGalleryView name={p.name} photos={[...(p.imageUrl ? [p.imageUrl] : []), ...(p.galleryUrls ?? [])]} /> : <div className="hasad-product-placeholder" aria-label={`لا تتوفر صورة لـ ${p.name}`}><BoxIcon aria-hidden="true"/><span>الصورة غير متوفرة</span></div>}
          <div className="product-copy"><h3><Link href={detailPath} prefetch={false}>{p.name}</Link></h3><p>{p.unitSize}</p>{p.brandImageUrl && <CatalogImage key={p.brandImageUrl} src={p.brandImageUrl} alt="" width={64} height={32} />}{discounted && Number.isFinite(base) && base > current && <p>قبل الخصم: <del><bdi>{money.format(base)}</bdi></del></p>}<strong><bdi>{money.format(current)}</bdi></strong>{Number(p.cashbackPercentage) > 0 && <p>مكافآت {p.cashbackPercentage}%</p>}</div>
          {qty ? <QuantityStepper value={qty} label={p.name} max={MAX_CART_QUANTITY} onChange={value => setQuantity(p, value)}/> : <button className="btn btn-primary" type="button" onClick={() => setQuantity(p, 1)}>أضف للسلة</button>}
        </article>; })}</div> : <section className="catalog-zero" role="status"><h2>لا توجد أصناف مطابقة</h2><p>جرّب إزالة أحد الفلاتر أو عرض الكتالوج كاملًا.</p><button className="btn btn-primary" type="button" onClick={resetFilters}>عرض جميع الأصناف</button></section>}
      <CartBar products={products.map(p => ({ ...p, wholesalePrice: p.wholesalePrice ?? p.netPrice }))} cart={counts}/>
    </div>
  </section>;
}
