import { expect, test, type Page } from "@playwright/test";
const product = { id: "p1", name: "مياه معدنية", category: "مشروبات", unitSize: "كرتونة", wholesalePrice: "20", discountPercentage: "10", cashbackPercentage: "5", netPrice: "18" };
async function mockProducts(page: Page) {
  await page.route("**/api/products", route => route.fulfill({ json: { ok: true, data: [product], requestId: "products" } }));
}
test("يبقي الكتالوج والسلة متاحين عند فشل insights", async ({ page }) => {
  await mockProducts(page);
  await page.route("**/api/retailer/insights", route => route.fulfill({ status: 500, json: { ok: false, error: { code: "P2022", message: "تعذر تحميل مؤشرات المتجر" }, requestId: "insights-error" } }));
  await page.goto("/catalog-e2e");
  await expect(page.getByText(product.name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "أضف للسلة" }).click();
  await expect(page.getByRole("button", { name: "عرض السلة (1)" })).toBeVisible();
  await expect(page.locator(".inline-alert.warning")).toContainText("تعذر تحميل بيانات المتجر");
  await page.getByRole("button", { name: "عرض السلة (1)" }).click();
  const dialog = page.getByRole("dialog", { name: "سلة المشتريات" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("غير متاح حاليًا", { exact: true }).first()).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "استخدم رصيد المكافآت المتاح" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "تعذر التحقق من الرصيد" })).toBeDisabled();
});
test("لا يوجد تمرير أفقي في عرض 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await mockProducts(page);
  await page.route("**/api/retailer/insights", route => route.fulfill({ json: { ok: true, data: { wallet: "0", streak: 0, todayOrders: 0, dailyOrderLimit: 8, todaySpend: "0", maxDailySpend: "500", remainingDailySpend: "500", recommendations: [], message: "اختبار الهاتف" }, requestId: "insights" } }));
  await page.goto("/catalog-e2e");
  await expect(page.getByText(product.name, { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
