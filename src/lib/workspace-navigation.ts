export type WorkspaceKind = "admin" | "accounting" | "field";

export function currentWorkspaceLink<T extends { href: string }>(pathname: string, links: readonly T[]) {
 return links.reduce<T | undefined>((best, link) => {
  if (pathname !== link.href && !pathname.startsWith(`${link.href}/`)) return best;
  return !best || link.href.length > best.href.length ? link : best;
 }, undefined);
}

export function workspaceGroup(kind: WorkspaceKind, href: string) {
 if (kind === "field") return href === "/driver" || href === "/driver/locations" ? "الوردية والتوصيل" : "العمل الميداني";
 if (kind === "accounting") {
  if (href === "/admin") return "الإدارة";
  if (href === "/accounting/overview" || href === "/accounting") return "المتابعة والتقارير";
  if (href === "/accounting/shifts" || href === "/accounting/audit") return "التسوية والتدقيق";
  return "الذمم والدفعات";
 }
 if (href === "/admin") return "نظرة عامة";
 if (href === "/accounting") return "المالية";
 if (href.startsWith("/admin/warehouse") || href === "/admin/procurement" || href === "/admin/shifts") return "التشغيل والإمداد";
 if (["/admin/retailer-locations", "/admin/shop-enrollment", "/admin/field-shops"].includes(href)) return "المحلات والمندوبون";
 if (href === "/admin/product-demand") return "التحليلات والتقارير";
 return "الأصناف والحملات";
}

export function workspaceSearch(value: string) {
 return value.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase().trim();
}

export function workspaceSearchMatches(value: string, query: string) {
 const normalizedValue = workspaceSearch(value);
 const terms = workspaceSearch(query).split(/\s+/).filter(Boolean);
 return terms.length > 0 && terms.every(term => normalizedValue.includes(term));
}

export const workspaceShortcuts: Record<WorkspaceKind, readonly string[]> = {
 admin: ["/admin/field-shops", "/admin/warehouse/fulfillment", "/admin/product-demand", "/accounting"],
 accounting: ["/accounting/receivables", "/accounting/statements", "/accounting/shifts", "/accounting/audit"],
 field: ["/driver/shops", "/driver/shops/tracking", "/driver/locations"],
};
