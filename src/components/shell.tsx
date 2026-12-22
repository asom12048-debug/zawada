"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "./logout-button";
import { BoxIcon, ChartIcon, HomeIcon, ReceiptIcon, ShieldIcon, TruckIcon } from "./ui/icons";

const icons = [HomeIcon, BoxIcon, ReceiptIcon, TruckIcon, ChartIcon];

function isCurrentPath(pathname: string, href: string) {
  if (href === "/") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Shell({ title, links, children }: { title: string; links: { href: string; label: string }[]; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">انتقل إلى المحتوى</a>
      <header className="topbar">
        <div className="shell-container topbar-inner">
          <Link href="/" className="brand" aria-label="زوّادة، الصفحة الرئيسية">
            <span className="brand-mark" aria-hidden="true"><span>Z</span></span>
            <span><strong>زوّادة</strong><small>تشغيل موثوق لسلسلة التوزيع</small></span>
          </Link>
          <div className="topbar-actions">
            <span className="trust-chip"><ShieldIcon width={16}/><span>جلسة محمية</span></span>
            <LogoutButton />
          </div>
        </div>
        <div className="shell-container workspace-row">
          <div className="workspace-context"><p className="eyebrow">مساحة العمل</p><h1>{title}</h1></div>
          <span className="session-state" role="status" aria-label="حالة الجلسة: نشطة"><i className="session-state-dot" aria-hidden="true"/>جلسة نشطة</span>
        </div>
        <nav className="shell-container main-nav" aria-label="التنقل الرئيسي">
          {links.map((link, index) => {
            const Icon = icons[index % icons.length];
            const active = isCurrentPath(pathname, link.href);
            return <Link key={link.href} href={link.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              <Icon aria-hidden="true"/><span>{link.label}</span>
            </Link>;
          })}
        </nav>
      </header>
      <main id="main-content" className="shell-container page-content" tabIndex={-1}>{children}</main>
      <footer className="app-footer shell-container"><span>زوّادة</span><span>تشغيل موثوق للتجارة اليومية</span></footer>
    </div>
  );
}
