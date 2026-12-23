"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoutButton } from "./logout-button";
import { BoxIcon, ChartIcon, HomeIcon, ReceiptIcon, ShieldIcon, TruckIcon } from "./ui/icons";
import { currentWorkspaceLink, workspaceGroup, workspaceSearchMatches, workspaceShortcuts, type WorkspaceKind } from "@/lib/workspace-navigation";
import "./workspace-operations.css";

const icons = { home: HomeIcon, box: BoxIcon, receipt: ReceiptIcon, truck: TruckIcon, chart: ChartIcon, shield: ShieldIcon };
type NavItem = { href: string; label: string; icon: keyof typeof icons };
const introductions: Record<WorkspaceKind, string> = {
 admin: "تابع المؤشرات، ونظّم عمليات المحلات والمستودعات من مكان واحد.",
 accounting: "راجع الذمم والتحصيل والتسويات، وانتقل مباشرة إلى الكشف أو سجل التدقيق.",
 field: "تابع الوردية والتسليم، وافتح أدوات العمل الميداني المتاحة لحسابك.",
};

function NavigationLink({ item, current, onClick }: { item: NavItem; current?: string; onClick?: () => void }) {
 const Icon = icons[item.icon];
 return <Link href={item.href} aria-label={item.label} aria-current={current === item.href ? "page" : undefined} onClick={onClick}><Icon aria-hidden="true"/><span>{item.label}</span></Link>;
}

function Brand({ href, children }: { href: string; children: string }) {
 return <Link href={href} className="hasad-brand"><span className="hasad-leaf" aria-hidden="true"/><span>{children}</span></Link>;
}

export function HasadWorkspace({ title, brand, links, children, variant = "standard" }: { title: string; brand: string; links: NavItem[]; children: React.ReactNode; variant?: "standard" | "retailer" }) {
 const pathname = usePathname();
 const home = links[0]?.href ?? "/";
 const kind: WorkspaceKind | undefined = home === "/admin" ? "admin" : home === "/accounting/overview" || home === "/accounting" ? "accounting" : home === "/driver" ? "field" : undefined;
 const current = currentWorkspaceLink(pathname, links);
 const [moreOpen, setMoreOpen] = useState(false);
 const moreToggle = useRef<HTMLButtonElement>(null);
 useEffect(() => setMoreOpen(false), [pathname]);
 useEffect(() => {
  if (!moreOpen) return;
  function closeOnEscape(event: KeyboardEvent) {
   if (event.key !== "Escape") return;
   setMoreOpen(false);
   moreToggle.current?.focus();
  }
  document.addEventListener("keydown", closeOnEscape);
  return () => document.removeEventListener("keydown", closeOnEscape);
 }, [moreOpen]);
 if (variant === "retailer") {
  const primaryHrefs = new Set([home, "/retailer/catalog", "/retailer/cart", "/retailer/orders"]);
  const primary = links.filter(item => primaryHrefs.has(item.href));
  const secondary = links.filter(item => !primaryHrefs.has(item.href));
  return <div className="hasad-workspace retailer-workspace" dir="rtl">
   <a className="skip-link" href="#main-content">انتقل إلى المحتوى</a>
   <aside className="retailer-rail">
    <Brand href={home}>{brand}</Brand>
    <p className="retailer-nav-label">مساحة التاجر</p>
    <nav aria-label="التنقل الرئيسي">{links.map(item => <NavigationLink key={item.href} item={item} current={current?.href}/>)}</nav>
    <div className="hasad-exit"><LogoutButton/></div>
   </aside>
   <div className="retailer-body">
    <header className="retailer-topbar">
     <div className="retailer-topbar-context">
      <span className="retailer-mobile-brand"><Brand href={home}>{brand}</Brand></span>
      <div><span>مساحة التاجر</span><strong>{current?.label ?? title}</strong></div>
     </div>
     <div className="retailer-topbar-actions">
      <Link href="/retailer/catalog" aria-label="الكتالوج"><BoxIcon aria-hidden="true"/><span>الكتالوج</span></Link>
      <Link href="/retailer/cart" aria-label="سلة الطلب"><ReceiptIcon aria-hidden="true"/><span>سلة الطلب</span></Link>
     </div>
    </header>
    <main id="main-content" className="hasad-content retailer-content" tabIndex={-1}>{children}</main>
   </div>
   <nav className="retailer-mobile-nav" aria-label="التنقل السريع">
    {primary.map(item => <NavigationLink key={item.href} item={item} current={current?.href}/>)}
    {secondary.length > 0 && <button ref={moreToggle} className="retailer-more-toggle" type="button" aria-expanded={moreOpen} aria-controls="retailer-more-links" onClick={() => setMoreOpen(value => !value)}>
     <ChartIcon aria-hidden="true"/><span>المزيد</span>
    </button>}
   </nav>
   {moreOpen && secondary.length > 0 && <div className="retailer-more-layer" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setMoreOpen(false); }}>
    <section id="retailer-more-links" className="retailer-more-panel" aria-label="أقسام إضافية">
     <div className="retailer-more-heading"><strong>أقسام مساحة التاجر</strong><button type="button" onClick={() => { setMoreOpen(false); moreToggle.current?.focus(); }}>إغلاق</button></div>
     <nav aria-label="أقسام إضافية">{secondary.map(item => <NavigationLink key={item.href} item={item} current={current?.href} onClick={() => setMoreOpen(false)}/>)}</nav>
     <div className="retailer-more-logout"><LogoutButton/></div>
    </section>
   </div>}
  </div>;
 }
 const shortcuts = kind && pathname === home ? workspaceShortcuts[kind].flatMap(href => links.filter(item => item.href === href)) : [];
 return <div className="hasad-workspace" data-ops-workspace={kind} dir="rtl">
  <a className="skip-link" href="#main-content">انتقل إلى المحتوى</a>
  {kind ? <OperationsRail key={pathname} kind={kind} brand={brand} links={links} home={home} current={current?.href} pathname={pathname}/> : <aside className="hasad-rail">
   <Brand href={home}>{brand}</Brand>
   <nav aria-label="التنقل الرئيسي">{links.map(item => <NavigationLink key={item.href} item={item} current={current?.href}/>)}</nav>
   <div className="hasad-exit"><LogoutButton/></div>
  </aside>}
  <div className="hasad-body">
   <header className="hasad-top"><span>{current?.label ?? title}</span><span className="hasad-session"><ShieldIcon aria-hidden="true"/>{title}</span></header>
   <main id="main-content" className="hasad-content" tabIndex={-1}>
    {kind && shortcuts.length > 0 ? <section className="ops-launchpad" aria-labelledby="workspace-shortcuts"><div><p className="ops-kicker">مساحة العمل</p><h2 id="workspace-shortcuts">{title}</h2><p>{introductions[kind]}</p></div><nav aria-label="اختصارات العمل" className="ops-shortcut-grid">{shortcuts.map(({ href, label, icon }) => { const Icon = icons[icon]; return <Link href={href} key={href}><Icon aria-hidden="true"/><span>{label}</span><span aria-hidden="true">←</span></Link>; })}</nav></section> : null}
    {children}
   </main>
  </div>
 </div>;
}

function OperationsRail({ kind, brand, links, home, current, pathname }: { kind: WorkspaceKind; brand: string; links: NavItem[]; home: string; current?: string; pathname: string }) {
 const [query, setQuery] = useState("");
 const [open, setOpen] = useState(false);
 const toggle = useRef<HTMLButtonElement>(null);
 const searchInput = useRef<HTMLInputElement>(null);
 useEffect(() => {
  function handleKeyboardShortcut(event: KeyboardEvent) {
   if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    setOpen(true);
    window.requestAnimationFrame(() => {
     searchInput.current?.focus();
     searchInput.current?.select();
    });
    return;
   }
   if (event.key === "Escape" && document.activeElement === searchInput.current && query) {
    event.preventDefault();
    setQuery("");
   }
  }
  window.addEventListener("keydown", handleKeyboardShortcut);
  return () => window.removeEventListener("keydown", handleKeyboardShortcut);
 }, [query]);
 const mobilePrimary = kind === "field"
  ? links.filter(item => item.href === home || item.href === "/driver/locations")
  : kind === "accounting"
   ? links.filter(item => item.href === home || item.href === "/accounting/receivables" || item.href === "/accounting/shifts").map(item => ({
    ...item,
    label: item.href === home ? "المتابعة" : item.href === "/accounting/receivables" ? "الذمم" : "الورديات",
   }))
  : [];
 const mobileNavigationClass = kind === "field" ? "field-mobile-nav" : kind === "accounting" ? "accounting-mobile-nav" : null;
 const groups = new Map<string, NavItem[]>();
 let matches = 0;
 for (const item of links) {
  const group = workspaceGroup(kind, item.href);
  if (query && !workspaceSearchMatches(`${item.label} ${group}`, query)) continue;
  const items = groups.get(group) ?? [];
  items.push(item);
  groups.set(group, items);
  matches++;
 }
 function closeMobile() {
  if (!toggle.current?.getClientRects().length) return;
  setOpen(false);
  toggle.current.focus();
 }
 return <aside className="hasad-rail" onKeyDown={event => { if (open && event.key === "Escape") closeMobile(); }}>
  <div className="ops-rail-heading"><Brand href={home}>{brand}</Brand>{kind === "admin" && <button ref={toggle} type="button" className="ops-nav-toggle" aria-expanded={open} aria-controls="workspace-navigation" onClick={() => setOpen(value => !value)}>{open ? "إغلاق القائمة" : "القائمة"}</button>}</div>
  {mobileNavigationClass && <nav className={mobileNavigationClass} aria-label={kind === "field" ? "التنقل الميداني" : "التنقل المالي"}>
   {mobilePrimary.map(item => <NavigationLink key={item.href} item={item} current={current} onClick={closeMobile}/>)}
   <button ref={toggle} type="button" aria-expanded={open} aria-controls="workspace-navigation" onClick={() => setOpen(value => !value)}><ChartIcon aria-hidden="true"/><span>{open ? "إغلاق القائمة" : "القائمة"}</span></button>
  </nav>}
  <div id="workspace-navigation" className="ops-nav-panel" data-open={open}>
   <div className="ops-nav-search">
    <label htmlFor="workspace-search">بحث في أقسام المساحة <span className="ops-search-shortcut">Ctrl K</span></label>
    <div className="ops-nav-search-field">
     <input ref={searchInput} id="workspace-search" type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="مثال: مستودع، ذمم، تسليم" aria-keyshortcuts="Control+K Meta+K"/>
     {query && <button type="button" className="ops-search-clear" aria-label="مسح البحث" onClick={() => { setQuery(""); searchInput.current?.focus(); }}>مسح</button>}
    </div>
   </div>
   <nav aria-label="التنقل الرئيسي">{Array.from(groups, ([group, items]) => <div className="ops-nav-group" key={group}><p>{group}</p>{items.map(item => <NavigationLink key={item.href} item={item} current={current} onClick={item.href === pathname ? closeMobile : undefined}/>)}</div>)}</nav>
   {query && <p className="ops-search-status" role="status">{matches ? `${matches.toLocaleString("ar-PS-u-nu-latn")} نتيجة` : "ما في أقسام مطابقة."}</p>}
   <div className="hasad-exit"><LogoutButton/></div>
  </div>
 </aside>;
}
