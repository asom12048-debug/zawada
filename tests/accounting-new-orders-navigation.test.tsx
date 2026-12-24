import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn() }));
vi.mock("@/lib/authorize", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/components/hasad-workspace", async () => {
  const { createElement } = await import("react");
  return {
    HasadWorkspace: ({ links, children }: { links: Array<{ href: string; label: string }>; children: React.ReactNode }) =>
      createElement("nav", { "aria-label": "الحسابات" },
        ...links.map(link => createElement("a", { href: link.href, key: link.href }, link.label)),
        children),
  };
});
import AccountingLayout from "../src/app/accounting/layout";

beforeEach(() => { mocks.requireRole.mockReset(); });

describe("accounting new orders navigation", () => {
  it.each(["ACCOUNTANT", "ADMIN"])("renders the new orders link for %s", async role => {
    mocks.requireRole.mockResolvedValue({ user: { role } });
    const layout = await AccountingLayout({ children: createElement("span", null, "محتوى") });
    const html = renderToStaticMarkup(layout);
    expect(html).toContain('href="/accounting/new-orders"');
    expect(html).toContain(">الطلبات الجديدة</a>");
    expect(mocks.requireRole).toHaveBeenCalledWith(["ADMIN", "ACCOUNTANT"]);
  });

  it("does not render navigation when role authorization fails", async () => {
    mocks.requireRole.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(AccountingLayout({ children: null })).rejects.toThrow("FORBIDDEN");
  });
});
