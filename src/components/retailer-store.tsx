"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BoxIcon, ReceiptIcon, SparkIcon } from "./ui/icons";
import { CatalogImage } from "./catalog-product-media";
import { catalogProductPath } from "@/lib/catalog-product-path";
import { createCartSnapshot, restoreCartSnapshot, type ClearedCartSnapshot } from "@/lib/cart-history";
import { retailerCartStorageKey, retailerCheckoutAttemptStorageKey, retailerReorderResultStorageKey } from "@/lib/retailer-cart-storage";
import { idempotencyAttemptFor } from "@/lib/idempotency-attempt";
import { buildCartLines, buildOrderItems, buildRecommendedCart, calculateCartTotals, cartUnitCount, isCartOverLimit, parseCart, serializeCart, setCartQuantity } from "@/lib/cart";

type Product = { id:string; name:string; category:string; unitSize:string; wholesalePrice:string; discountPercentage:string; cashbackPercentage:string; netPrice:string; imageUrl?:string|null };
type Insights = { wallet:string; streak:number; todayOrders:number; dailyOrderLimit:number; todaySpend:string; maxDailySpend:string; remainingDailySpend:string; message:string; recommendations:{id:string;name:string;qty:number;unitSize:string}[] };
type ApiEnvelope<T> = { ok:true; data:T; requestId:string } | { ok:false; error:{ code:string; message:string; details?:unknown }; requestId:string };
type SortKey = "recommended"|"price-asc"|"price-desc"|"cashback";
type ReorderResult = { addedKinds:number; addedUnits:number; unavailableCount:number; createdAt:string };
const EMPTY_PRODUCT_IMAGES: Record<string,string>={};
const money=(value:number|string)=>new Intl.NumberFormat("ar-PS-u-nu-latn",{style:"currency",currency:"ILS",maximumFractionDigits:2}).format(Number(value));
function apiData<T>(body: unknown): T { if(body&&typeof body==="object"&&"ok" in body){const envelope=body as ApiEnvelope<T>;if(envelope.ok)return envelope.data;throw new Error(envelope.error.message)}return body as T }
function apiMessage(body: unknown,fallback:string){if(body&&typeof body==="object"&&"error" in body){const error=(body as {error?:unknown}).error;if(typeof error==="string")return error;if(error&&typeof error==="object"&&"message" in error&&typeof (error as {message?:unknown}).message==="string")return (error as {message:string}).message}return fallback}
async function fetchApiData<T>(url:string,fallback:string):Promise<T>{const response=await fetch(url);const body=await response.json();if(!response.ok)throw new Error(apiMessage(body,fallback));return apiData<T>(body)}

export function RetailerStore({ productImages = EMPTY_PRODUCT_IMAGES, initialProducts, scope }: { productImages?: Record<string, string>; initialProducts?: Product[]; scope: string }){
  const cartKey = retailerCartStorageKey(scope);
  const reorderResultKey = retailerReorderResultStorageKey(scope);
  const checkoutAttemptKey = retailerCheckoutAttemptStorageKey(scope);
  const checkoutAttempt = useRef<{ signature: string; key: string } | null>(null);
  const [products,setProducts]=useState<Product[]>(()=> (initialProducts ?? []).map(product=>({...product,imageUrl:product.imageUrl||productImages[product.id]||null}))); const [insights,setInsights]=useState<Insights|null>(null); const [insightsLoading,setInsightsLoading]=useState(true);
  const [cart,setCart]=useState<Record<string,number>>({}); const [cartReadyFor,setCartReadyFor]=useState<string|null>(null); const [redeem,setRedeem]=useState(false);
  const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(initialProducts===undefined); const [loadError,setLoadError]=useState(false);
  const [query,setQuery]=useState(""); const [category,setCategory]=useState("الكل"); const [sort,setSort]=useState<SortKey>("recommended"); const [cartOpen,setCartOpen]=useState(false);
  const [reorderResult,setReorderResult]=useState<ReorderResult|null>(null); const [clearConfirm,setClearConfirm]=useState(false);
  const [clearedSnapshot,setClearedSnapshot]=useState<ClearedCartSnapshot|null>(null);
  const refreshInsights=useCallback(async()=>{
    setInsightsLoading(true);
    try{
      setInsights(await fetchApiData<Insights>("/api/retailer/insights","تعذر تحميل بيانات المتجر"));
    }catch{
      setInsights(null);
      setRedeem(false);
    }finally{
      setInsightsLoading(false);
    }
  },[]);
  const load=useCallback(async()=>{
    setLoading(true);setLoadError(false);
    try{
      const [rows]=await Promise.all([
        fetchApiData<Product[]>("/api/products","تعذر تحميل المنتجات"),
        refreshInsights(),
      ]);
      setProducts(rows.map(product=>({...product,imageUrl:product.imageUrl||productImages[product.id]||null})));
    }catch{setLoadError(true);toast.error("تعذر تحميل المنتجات")}
    finally{setLoading(false)}
  },[productImages,refreshInsights]);
  useEffect(()=>{
    checkoutAttempt.current=null;
    if(initialProducts!==undefined){
      setProducts(initialProducts.map(product=>({...product,imageUrl:product.imageUrl||productImages[product.id]||null})));
      setLoading(false);
      setLoadError(false);
      void refreshInsights();
    }else{
      void load();
    }
    const saved=localStorage.getItem(cartKey);
    if(saved){
      const restored=parseCart(saved);
      setCart(restored);
      if(!Object.keys(restored).length)localStorage.removeItem(cartKey);
    } else {
      setCart({});
    }
    setCartReadyFor(scope);
    const rawResult=sessionStorage.getItem(reorderResultKey);
    if(rawResult)try{
      const result=JSON.parse(rawResult) as ReorderResult;
      setReorderResult(result);
      sessionStorage.removeItem(reorderResultKey);
      toast.success(`تم تجهيز ${result.addedKinds} أصناف في السلة`);
    }catch{sessionStorage.removeItem(reorderResultKey)}
  },[cartKey,initialProducts,load,productImages,reorderResultKey,refreshInsights,scope]);
  useEffect(()=>{if(cartReadyFor===scope)localStorage.setItem(cartKey,serializeCart(cart))},[cartKey,cart,cartReadyFor,scope]);
  useEffect(()=>{if(!cartOpen)return;const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==="Escape")setCartOpen(false)};document.addEventListener("keydown",closeOnEscape);return()=>document.removeEventListener("keydown",closeOnEscape)},[cartOpen]);
  const categories=useMemo(()=>["الكل",...Array.from(new Set(products.map(p=>p.category)))],[products]);
  const categoryCounts=useMemo(()=>{const counts=new Map<string,number>();for(const product of products)counts.set(product.category,(counts.get(product.category)??0)+1);return counts},[products]);
  const visible=useMemo(()=>{const searchTerm=query.trim().toLowerCase();const rows=products.filter(p=>(category==="الكل"||p.category===category)&&(`${p.name} ${p.category} ${p.unitSize}`.toLowerCase().includes(searchTerm)));return [...rows].sort((a,b)=>sort==="price-asc"?Number(a.netPrice)-Number(b.netPrice):sort==="price-desc"?Number(b.netPrice)-Number(a.netPrice):sort==="cashback"?Number(b.cashbackPercentage)-Number(a.cashbackPercentage):0)},[products,query,category,sort]);
  const lines=useMemo(()=>buildCartLines(products,cart),[products,cart]);
  const count=useMemo(()=>cartUnitCount(cart),[cart]);
  const {subtotal,total,cashback}=useMemo(()=>calculateCartTotals(lines),[lines]);
  const remaining=insights?Number(insights.remainingDailySpend):null; const overLimit=remaining!==null&&isCartOverLimit(total,remaining);
  function quantity(id:string,next:number){setCart(c=>setCartQuantity(c,id,next))}
  function clearCart(){const snapshot=createCartSnapshot(cart,redeem);if(!snapshot)return;setClearedSnapshot(snapshot);setCart({});setRedeem(false);setClearConfirm(false);setCartOpen(false);localStorage.removeItem(cartKey);toast.success("تم تفريغ السلة",{duration:8000,action:{label:"تراجع",onClick:()=>undoClearCart(snapshot)}})}
  function undoClearCart(snapshot=clearedSnapshot){const restored=restoreCartSnapshot(snapshot);if(!restored)return;setCart(restored.cart);setRedeem(restored.redeemCashback);setClearedSnapshot(null);localStorage.setItem(cartKey,serializeCart(restored.cart));toast.success("تمت استعادة السلة")}
  function smartCart(){setCart(buildRecommendedCart(insights?.recommendations??[]));toast.success("تم تجهيز سلتك المقترحة. يمكنك تعديلها.")}
  async function checkout(){
    if(!count||!insights||overLimit||busy)return;
    setBusy(true);
    try{
      const items=buildOrderItems(cart).sort((a,b)=>a.productId.localeCompare(b.productId));
      const signature=JSON.stringify({items,redeemCashback:redeem});
      let saved:{signature:string;key:string}|null=null;
      try{saved=JSON.parse(sessionStorage.getItem(checkoutAttemptKey)??"null")}catch{}
      const previous=checkoutAttempt.current??saved;
      const currentAttempt=idempotencyAttemptFor(previous,signature,()=>crypto.randomUUID());
      const idempotencyKey=currentAttempt.key;
      checkoutAttempt.current=currentAttempt;
      try{sessionStorage.setItem(checkoutAttemptKey,JSON.stringify(checkoutAttempt.current))}catch{}
      const response=await fetch("/api/orders",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({items,redeemCashback:redeem,idempotencyKey})});
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!body.ok)throw new Error(apiMessage(body,"تعذر إرسال الطلب. حاول مجددًا."));
      if(typeof body.data?.order?.id!=="string")throw new Error("تعذر التحقق من رقم الطلب. أعد المحاولة بنفس السلة.");
      setCart({});localStorage.removeItem(cartKey);setCartOpen(false);
      checkoutAttempt.current=null;
      try{sessionStorage.removeItem(checkoutAttemptKey)}catch{}
      toast.success("تم إرسال طلبك بنجاح.");
      await refreshInsights();
    }catch(e){toast.error(e instanceof Error?e.message:"تعذر إرسال الطلب. حاول مجددًا.")}
    finally{setBusy(false)}
  }
  if(loading)return <StoreSkeleton/>;
  if(loadError)return <section className="catalog-error" role="alert" aria-labelledby="catalog-error-title"><div className="catalog-error-icon" aria-hidden="true">!</div><p className="eyebrow">تعذر تحميل المنتجات</p><h2 id="catalog-error-title">تعذر تحميل الصفحة</h2><p>تحقق من اتصالك وحاول مجددًا.</p><div className="catalog-error-safe"><strong>سلتك محفوظة</strong><span>لن تفقد المنتجات والكميات المحفوظة على جهازك.</span></div><div className="catalog-error-actions"><button className="btn btn-primary" type="button" onClick={()=>void load()}>إعادة المحاولة</button><button className="btn btn-secondary" type="button" onClick={()=>window.location.reload()}>تحديث الصفحة</button></div></section>;
  return <div className="store-page">
    {clearedSnapshot&&Object.keys(clearedSnapshot.cart).length>0&&<section className="undo-banner" role="status" aria-live="polite"><div><strong>تم تفريغ السلة</strong><p>يمكنك استعادة سلتك.</p></div><div><button className="btn btn-secondary" onClick={()=>undoClearCart()}>تراجع</button><button className="icon-button" onClick={()=>setClearedSnapshot(null)} aria-label="إغلاق إشعار التراجع">×</button></div></section>}
    {reorderResult&&<section className={reorderResult.unavailableCount>0?"reorder-result warning":"reorder-result success"} role="status" aria-live="polite"><div><strong>{reorderResult.unavailableCount>0?"تم تجهيز بعض منتجات الطلب":"تم تجهيز إعادة الطلب بنجاح"}</strong><p>أُضيف {reorderResult.addedKinds} أصناف، بإجمالي {reorderResult.addedUnits} وحدات.{reorderResult.unavailableCount>0?` ${reorderResult.unavailableCount} أصناف غير متاحة حاليًا.`:""} راجع الأسعار والكميات قبل التأكيد.</p></div><div><button className="btn btn-secondary" onClick={()=>setCartOpen(true)}>عرض السلة</button><button className="icon-button" onClick={()=>setReorderResult(null)} aria-label="إغلاق إشعار إعادة الطلب">×</button></div></section>}
    {insights===null&&!insightsLoading&&<div className="inline-alert warning" role="alert" aria-live="polite"><span>تعذر تحميل بيانات المتجر. يمكنك متابعة التسوق.</span><button className="btn btn-secondary" type="button" onClick={()=>void refreshInsights()}>إعادة المحاولة</button></div>}
    <section className="store-hero"><div><h2>جهّز طلبك</h2><p>{insights?.message||"اختر منتجاتك وراجع الأسعار قبل الطلب."}</p><div className="hero-actions"><button className="btn btn-primary" onClick={smartCart} disabled={!insights?.recommendations.length}><SparkIcon/>سلة مقترحة</button><button className="btn btn-secondary" onClick={()=>setCartOpen(true)}><ReceiptIcon/>عرض السلة ({count})</button></div></div>
      <div className="retailer-metrics"><div><span>المتاح للشراء اليوم</span><strong>{remaining===null?"غير متاح حاليًا":money(remaining)}</strong></div><div><span>طلبات اليوم</span><strong>{insights?`${insights.todayOrders} / ${insights.dailyOrderLimit}`:"غير متاح حاليًا"}</strong></div></div></section>
    <section aria-labelledby="catalog-heading"><div className="section-header"><div><p className="eyebrow">المنتجات</p><h2 id="catalog-heading">اختر منتجاتك</h2><p>{visible.length} منتج متاح</p></div></div>
      <div className="catalog-toolbar"><label className="search-field"><span className="sr-only">ابحث عن منتج</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث عن منتج..." autoComplete="off"/>{query&&<button type="button" className="search-clear" onClick={()=>setQuery("")} aria-label="مسح البحث">×</button>}</label><label><span className="sr-only">ترتيب المنتجات</span><select value={sort} onChange={e=>setSort(e.target.value as SortKey)}><option value="recommended">الترتيب الافتراضي</option><option value="price-asc">الأقل سعرًا</option><option value="price-desc">الأعلى سعرًا</option><option value="cashback">أعلى مكافأة</option></select></label></div>
      <div className="category-strip" aria-label="فئات المنتجات">{categories.map(c=><button key={c} className={category===c?"category-chip active":"category-chip"} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c==="الكل"?"جميع الفئات":c}<small>{c==="الكل"?products.length:(categoryCounts.get(c)??0)}</small></button>)}</div>
      <div className="catalog-results" aria-live="polite"><span>عرض <strong>{visible.length}</strong> من {products.length} منتج</span>{(query||category!=="الكل")&&<button type="button" onClick={()=>{setQuery("");setCategory("الكل")}}>إلغاء التصفية</button>}</div>
      {visible.length?<div className="product-grid">{visible.map(p=><ProductCard key={p.id} product={p} qty={cart[p.id]??0} onQty={n=>quantity(p.id,n)}/>)}</div>:products.length===0?<section className="catalog-empty" role="status" aria-labelledby="catalog-empty-title"><div className="catalog-empty-icon" aria-hidden="true"><BoxIcon/></div><p className="eyebrow">المنتجات</p><h3 id="catalog-empty-title">لا توجد منتجات حاليًا</h3><p>يمكنك المحاولة لاحقًا. سلتك محفوظة.</p><button className="btn btn-primary" type="button" onClick={()=>void load()}>تحديث المنتجات</button></section>:<section className="catalog-empty filtered" role="status" aria-live="polite" aria-labelledby="catalog-no-results-title"><div className="catalog-empty-icon" aria-hidden="true">⌕</div><p className="eyebrow">البحث</p><h3 id="catalog-no-results-title">لا توجد نتائج مطابقة</h3><p>جرّب البحث بكلمة أخرى أو غيّر الفئة.</p><div className="empty-filter-summary">{query&&<span>البحث: {query}</span>}{category!=="الكل"&&<span>الفئة: {category}</span>}</div><div className="catalog-empty-actions">{query&&<button className="btn btn-secondary" type="button" onClick={()=>setQuery("")}>مسح البحث</button>}{category!=="الكل"&&<button className="btn btn-secondary" type="button" onClick={()=>setCategory("الكل")}>جميع الفئات</button>}<button className="btn btn-primary" type="button" onClick={()=>{setQuery("");setCategory("الكل")}}>عرض المنتجات</button></div></section>}</section>
    {count>0&&<button className="mobile-cart-bar" onClick={()=>setCartOpen(true)}><span>السلة · {count} قطعة</span><strong>{money(total)}</strong></button>}
    {cartOpen&&<CartDrawer lines={lines} subtotal={subtotal} total={total} cashback={cashback} remaining={remaining} insightsAvailable={Boolean(insights)} redeem={redeem} setRedeem={setRedeem} overLimit={overLimit} busy={busy} close={()=>setCartOpen(false)} change={quantity} checkout={checkout} requestClear={()=>setClearConfirm(true)} insightsLoading={insightsLoading}/>}
    {clearConfirm&&<div className="confirm-layer" role="presentation" onMouseDown={e=>{if(e.currentTarget===e.target)setClearConfirm(false)}}><section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="clear-cart-title" aria-describedby="clear-cart-description"><span className="danger-symbol" aria-hidden="true">!</span><h2 id="clear-cart-title">تفريغ السلة؟</h2><p id="clear-cart-description">سيتم حذف جميع المنتجات من السلة. يمكنك التراجع بعد التفريغ ما دمت في هذه الصفحة.</p><div><button className="btn btn-ghost" onClick={()=>setClearConfirm(false)}>إلغاء</button><button className="btn btn-danger" onClick={clearCart}>تفريغ السلة</button></div></section></div>}
  </div>
}
function ProductCard({product,qty,onQty}:{product:Product;qty:number;onQty:(n:number)=>void}){const discount=Number(product.discountPercentage);return <article className="product-card"><div className="product-visual" aria-hidden="true">{product.imageUrl?<CatalogImage src={product.imageUrl} alt="" width={180} height={140}/>:<BoxIcon width={40} height={40}/>}<span>{product.category}</span></div><div className="product-copy"><div className="product-tags">{discount>0&&<span className="badge badge-success">خصم {discount}%</span>}{Number(product.cashbackPercentage)>0&&<span className="badge badge-warning">مكافأة {product.cashbackPercentage}%</span>}</div><h3><Link href={catalogProductPath(product.id)}>{product.name}</Link></h3><p>{product.unitSize}</p><div className="price-row"><strong>{money(product.netPrice)}</strong>{discount>0&&<del>{money(product.wholesalePrice)}</del>}</div><p className="unit-note">السعر بعد الخصم</p></div>{qty===0?<button className="btn btn-primary add-button" onClick={()=>onQty(1)}>أضف للسلة</button>:<div className="quantity-control" aria-label={`كمية ${product.name}`}><button onClick={()=>onQty(qty-1)} aria-label="تقليل الكمية">−</button><output aria-live="polite">{qty}</output><button onClick={()=>onQty(qty+1)} aria-label="زيادة الكمية">+</button></div>}</article>}
function CartDrawer({lines,subtotal,total,cashback,remaining,insightsAvailable,redeem,setRedeem,overLimit,busy,close,change,checkout,requestClear,insightsLoading}:{lines:(Product&{quantity:number})[];subtotal:number;total:number;cashback:number;remaining:number|null;insightsAvailable:boolean;redeem:boolean;setRedeem:(v:boolean)=>void;overLimit:boolean;busy:boolean;close:()=>void;change:(id:string,n:number)=>void;checkout:()=>void;requestClear:()=>void;insightsLoading:boolean}){return <div className="drawer-layer" role="presentation" onMouseDown={e=>{if(e.currentTarget===e.target)close()}}><aside className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title"><header><div><p className="eyebrow">مراجعة الطلب</p><h2 id="cart-title">سلة المشتريات</h2></div><button className="icon-button" onClick={close} aria-label="إغلاق السلة">×</button></header><div className="cart-lines">{lines.map(p=><div className="cart-line" key={p.id}><div><strong>{p.name}</strong><small>{p.unitSize} · {money(p.netPrice)} للوحدة</small></div><div className="quantity-control compact"><button onClick={()=>change(p.id,p.quantity-1)} aria-label={`تقليل كمية ${p.name}`}>−</button><output>{p.quantity}</output><button onClick={()=>change(p.id,p.quantity+1)} aria-label={`زيادة كمية ${p.name}`}>+</button></div></div>)}</div><div className="cart-summary"><p><span>السعر الأصلي</span><span>{money(subtotal)}</span></p><p className="saving"><span>إجمالي الخصم</span><span>{money(subtotal-total)}</span></p><p><span>مكافآت متوقعة</span><span>{money(cashback)}</span></p><p className="cart-total"><span>الإجمالي</span><strong>{money(total)}</strong></p><p><span>المتاح للشراء اليوم</span><span>{remaining===null?"غير متاح حاليًا":money(remaining)}</span></p></div><label className="check-row"><input type="checkbox" checked={redeem} disabled={!insightsAvailable} onChange={e=>setRedeem(e.target.checked)}/><span>استخدم رصيد المكافآت المتاح</span></label>{!insightsAvailable&&<small>{insightsLoading?"جارٍ تحميل رصيد الشراء وحد الإنفاق...":"رصيد الشراء غير متاح حاليًا. حدّث بيانات المتجر قبل التأكيد."}</small>}{overLimit&&<div className="inline-alert danger" role="alert">تجاوز الطلب المبلغ المتاح. قلّل الكميات.</div>}<div className="cart-final-actions"><button className="btn btn-danger-outline" type="button" disabled={busy||!lines.length} onClick={requestClear}>تفريغ السلة</button><button className="btn btn-primary checkout-button" disabled={busy||!insightsAvailable||overLimit||!lines.length} onClick={checkout}>{busy?"جارٍ إرسال الطلب...":!insightsAvailable?(insightsLoading?"جارٍ التحقق من الرصيد...":"تعذر التحقق من الرصيد"): "تأكيد الطلب"}</button></div><p className="safe-note">راجع الأسعار والكميات قبل التأكيد.</p></aside></div>}
function StoreSkeleton(){return <div className="store-loading" role="status" aria-live="polite" aria-busy="true"><span className="sr-only">جارٍ تحميل المنتجات...</span><section className="store-hero-skeleton" aria-hidden="true"><div className="skeleton-copy"><i className="skeleton-line short"/><i className="skeleton-line title"/><i className="skeleton-line"/><i className="skeleton-line medium"/><div className="skeleton-actions"><i/><i/></div></div><div className="skeleton-metrics">{Array.from({length:2},(_,i)=><i key={i}/>)}</div></section><section className="catalog-loading" aria-hidden="true"><div className="skeleton-heading"><i className="skeleton-line short"/><i className="skeleton-line title"/></div><div className="skeleton-toolbar"><i/><i/></div><div className="skeleton-chips">{Array.from({length:5},(_,i)=><i key={i}/>)}</div><div className="skeleton-grid">{Array.from({length:6},(_,i)=><article className="product-skeleton" key={i}><i className="skeleton-product-image"/><i className="skeleton-line short"/><i className="skeleton-line title"/><i className="skeleton-line medium"/><i className="skeleton-product-action"/></article>)}</div></section></div>}
