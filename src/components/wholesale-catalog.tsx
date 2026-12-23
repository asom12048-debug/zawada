"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { cartUnitCount, MAX_CART_QUANTITY, parseCart, serializeCart, setCartQuantity, type CartState } from "@/lib/cart";
import { catalogChoices, catalogMatches } from "@/lib/catalog-facets";
import { retailerCartStorageKey } from "@/lib/retailer-cart-storage";
import { catalogProductPath } from "@/lib/catalog-product-path";
import { changeCatalogFavorite } from "@/lib/hasad-catalog-favorite-action";
import { CatalogImage } from "./catalog-product-media";
import { CatalogGalleryView } from "./catalog-gallery-view";
import { BoxIcon } from "./ui/icons";
import { QuantityStepper } from "./ui/quantity-stepper";
import "./hasad-catalog.css";

type Product = { id: string; name: string; category: string; productType: string | null; brand: string | null; sku: string; unitSize: string; netPrice: string; wholesalePrice?: string; discountPercentage: string; cashbackPercentage: string; description?: string | null; imageUrl?: string | null; brandImageUrl?: string | null; galleryUrls?: string[] };
const money = new Intl.NumberFormat("ar-PS-u-nu-latn", { style: "currency", currency: "ILS" });
export function WholesaleCatalog({ products, title, initialId, favoriteIds, scope }: { products: Product[]; title: string; initialId?: string; favoriteIds: string[]; scope: string }) {
  const cartKey = retailerCartStorageKey(scope);
  const initial = products.find(p => p.id === initialId);
  const [category, setCategory] = useState(initial?.category ?? ""); const [type, setType] = useState(initial?.productType ?? ""); const [brand, setBrand] = useState(initial?.brand ?? ""); const [query, setQuery] = useState(initial?.sku ?? ""); const [sort, setSort] = useState("");
  const [counts, setCounts] = useState<CartState>({}); const [onlyFavorites, setOnlyFavorites] = useState(false); const [status, setStatus] = useState(""); const [favoriteError, setFavoriteError] = useState(""); const [favoritePending, startFavoriteTransition] = useTransition();
  const [favorites, setFavorites] = useState(() => new Set(favoriteIds));
  useEffect(() => { try { setCounts(parseCart(localStorage.getItem(cartKey))); } catch { setStatus("تعذر قراءة السلة من هذا المتصفح."); } const sync = (event: StorageEvent) => { if (event.key === cartKey || event.key === null) setCounts(parseCart(event.newValue)); }; window.addEventListener("storage", sync); return () => window.removeEventListener("storage", sync); }, [cartKey]);
  const { categories, types, brands } = catalogChoices(products, category, type);
  const rows = catalogMatches(products, { category, type, brand, query }).filter(p => !onlyFavorites || favorites.has(p.id));
  if (sort) rows.sort((a,b) => (Number(a.netPrice) - Number(b.netPrice)) * (sort === "low" ? 1 : -1));
  const cartCount = cartUnitCount(counts);
  function setQuantity(product: Product, value: number) { try { const cart = parseCart(localStorage.getItem(cartKey)); const next = setCartQuantity(cart, product.id, value); localStorage.setItem(cartKey, serializeCart(next)); setCounts(next); setStatus(`كمية ${product.name} في السلة: ${next[product.id] ?? 0}.`); } catch { setStatus("تعذر حفظ السلة في هذا المتصفح."); } }
  function resetFilters() { setCategory(""); setType(""); setBrand(""); setQuery(""); setSort(""); setOnlyFavorites(false); }
  function toggleFavorite(product: Product) { if (favoritePending) return; const save = !favorites.has(product.id); setFavoriteError(""); startFavoriteTransition(async () => { try { await changeCatalogFavorite(product.id, save); setFavorites(current => { const next = new Set(current); if (save) next.add(product.id); else next.delete(product.id); return next; }); } catch { setFavoriteError("تعذر تحديث مفضّلة الحساب. حاول مرة ثانية."); } }); }
  return <section className="store-page wholesale-catalog hasad-catalog" aria-labelledby="browse-title">
    <div className="section-header"><div><p className="eyebrow">كتالوج الجملة</p><h1 id="browse-title">{title}</h1><p>ابحث عن الصنف، ثم صفِّ النتائج حسب النوع أو الماركة.</p></div><Link className="btn btn-primary" href="/retailer/cart">سلة الطلب ({cartCount})</Link></div>
    <div className="wholesale-grid"><aside><h2>الأقسام</h2>{["", ...categories].map(c => <button key={c} className={category === c ? "btn btn-primary" : "btn btn-secondary"} type="button" aria-pressed={category === c} onClick={() => { setCategory(c); setType(""); setBrand(""); }}>{c || "كل الأصناف"}</button>)}</aside>
    <div><div className="wholesale-filters"><label>بحث<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="اسم، ماركة، رمز الصنف" /></label><label>النوع<select value={type} onChange={e => { setType(e.target.value); setBrand(""); }}><option value="">كل الأنواع</option>{types.map(t => <option key={t}>{t}</option>)}</select></label><label>الماركة<select value={brand} onChange={e => setBrand(e.target.value)}><option value="">كل الماركات</option>{brands.map(b => <option key={b}>{b}</option>)}</select></label><label>الترتيب<select value={sort} onChange={e => setSort(e.target.value)}><option value="">الترتيب المقترح</option><option value="low">الأقل سعرًا</option><option value="high">الأعلى سعرًا</option></select></label></div>
      <div className="hasad-catalog-tools"><p aria-live="polite"><strong>{rows.length.toLocaleString("ar-PS-u-nu-latn")}</strong> صنف متاح</p><button type="button" className="btn btn-secondary" aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(value => !value)}>المفضلة فقط</button></div><p className="sr-only" role="status">{status}</p>{favoriteError && <p className="inline-alert danger" role="alert">{favoriteError}</p>}
      {rows.length ? <div className="product-grid">{rows.map(p => { const qty = counts[p.id] ?? 0; const favorite = favorites.has(p.id); const base = Number(p.wholesalePrice), current = Number(p.netPrice); const discounted = Number(p.discountPercentage) > 0; const detailPath = catalogProductPath(p.id); return <article className="product-card" key={p.id}>
          <div className="product-visual"><button type="button" className="hasad-favorite" aria-pressed={favorite} aria-label={`المفضلة: ${p.name}`} disabled={favoritePending} onClick={() => toggleFavorite(p)}>{favorite ? "♥" : "♡"}</button><span>{p.brand || p.category}</span>{discounted && <span className="badge badge-success">خصم {p.discountPercentage}%</span>}</div>
          {p.imageUrl || p.galleryUrls?.length ? <CatalogGalleryView name={p.name} photos={[...(p.imageUrl ? [p.imageUrl] : []), ...(p.galleryUrls ?? [])]} /> : <div className="hasad-product-placeholder" aria-label={`لا تتوفر صورة لـ ${p.name}`}><BoxIcon aria-hidden="true"/><span>الصورة غير متوفرة</span></div>}
          <div className="product-copy"><h3><Link href={detailPath} prefetch={false}>{p.name}</Link></h3><p>{p.unitSize} · <bdi>{p.sku}</bdi></p>{p.brandImageUrl && <CatalogImage key={p.brandImageUrl} src={p.brandImageUrl} alt="" width={64} height={32} />}{p.description && <p style={{ overflowWrap: "anywhere" }}>{p.description}</p>}{discounted && Number.isFinite(base) && base > current && <p>قبل الخصم: <del><bdi>{money.format(base)}</bdi></del></p>}<strong><bdi>{money.format(current)}</bdi></strong>{Number(p.cashbackPercentage) > 0 && <p>مكافآت {p.cashbackPercentage}%</p>}</div>
          <Link className="btn btn-secondary" href={detailPath} prefetch={false} aria-label={`تفاصيل الصنف: ${p.name}`}>تفاصيل الصنف</Link>
          {qty ? <QuantityStepper value={qty} label={p.name} max={MAX_CART_QUANTITY} onChange={value => setQuantity(p, value)}/> : <button className="btn btn-primary" type="button" onClick={() => setQuantity(p, 1)}>أضف للسلة</button>}
        </article>; })}</div> : <section className="catalog-zero" role="status"><h2>لا توجد أصناف مطابقة</h2><p>جرّب إزالة أحد الفلاتر أو عرض الكتالوج كاملًا.</p><button className="btn btn-primary" type="button" onClick={resetFilters}>عرض جميع الأصناف</button></section>}
      {cartCount > 0 && <Link className="btn btn-primary catalog-mobile-cart" href="/retailer/cart"><span>مراجعة السلة · {cartCount.toLocaleString("ar-PS-u-nu-latn")} قطعة</span><span>متابعة الطلب</span></Link>}
    </div></div>
  </section>;
}
