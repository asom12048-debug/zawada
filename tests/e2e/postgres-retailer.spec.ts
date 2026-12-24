import { expect, test, type Page, type TestInfo } from "@playwright/test";

test.skip(process.env.RUN_DB_E2E !== "true", "requires the PostgreSQL E2E harness");

test("loads the retailer catalog from PostgreSQL without API mocks", async ({ page }) => {
  const productsResponse = page.waitForResponse(response => response.url().includes("/api/products") && response.request().method() === "GET");
  await page.goto("/catalog-e2e");
  const response = await productsResponse;
  expect(response.ok()).toBe(true);
  const payload = await response.json();
  expect(payload.ok).toBe(true);
  expect(Array.isArray(payload.data)).toBe(true);
  expect(payload.data.length).toBeGreaterThan(0);
  const add = page.getByRole("button", { name: "أضف للسلة", exact: true }).first();
  await expect(add).toBeVisible();
  await add.click();
  await expect(page.getByRole("button", { name: "عرض السلة (1)" })).toBeVisible();
});

async function captureMobile(page: Page, info: TestInfo, name: string) {
  const original = page.viewportSize();
  if (!original) throw new Error("Expected a configured mobile viewport");
  try {
    for (const width of [original.width, 320]) {
      await page.setViewportSize({ width, height: original.height });
      await page.evaluate(async () => { await document.fonts.ready; });
      const label = `${name}-${width}px`;
      const path = info.outputPath("mobile-screenshots", `${label}.png`);
      await page.screenshot({ path, fullPage: true, animations: "disabled", scale: "css" });
      await info.attach(label, { path, contentType: "image/png" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect.soft(overflow, `${name}: horizontal page overflow at ${width}px`).toBeLessThanOrEqual(1);
    }
  } finally { await page.setViewportSize(original); }
}

async function signInDemo(page: Page, email: string, destination: string) {
  // Matches the password used by the isolated PostgreSQL browser harness only.
  await page.getByLabel("رقم الجوال أو البريد الإلكتروني", { exact: true }).fill(email, { timeout: 15_000 });
  await page.getByLabel("كلمة المرور", { exact: true }).fill("ci-e2e-demo-password", { timeout: 15_000 });
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click({ timeout: 15_000 });
  await expect(page).toHaveURL(url => url.pathname === destination, { timeout: 30_000 });
}

test("Hasad mobile: real login, storefront, catalog, cart, wallet and statement", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium-390", "mobile comparison uses the 390px Chrome project and captures 320px as a comparison");
  test.setTimeout(150_000);
  await page.goto("/login?callbackUrl=%2Fretailer");
  await expect(page.getByRole("button", { name: "تسجيل الدخول", exact: true })).toBeVisible();
  await captureMobile(page, info, "01-login");
  const productApiRequests: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/products") productApiRequests.push(request.url());
  });
  const insightsResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/retailer/insights" && response.request().method() === "GET",
  );
  await signInDemo(page, "retailer@jit.ps", "/retailer");
  await expect(page.locator(".hasad-hero")).toBeVisible();
  await expect(page.locator(".product-card").first()).toBeVisible();
  expect((await insightsResponse).ok()).toBe(true);
  expect(productApiRequests).toEqual([]);
  await captureMobile(page, info, "02-storefront");

  await page.goto("/retailer/catalog");
  const firstProduct = page.locator(".product-card").first();
  const productName = (await firstProduct.locator("h3").innerText()).trim();
  const add = firstProduct.getByRole("button", { name: "أضف للسلة", exact: true });
  await expect(add).toBeVisible();
  await captureMobile(page, info, "03-catalog");
  await add.click();
  await expect(page.getByRole("link", { name: "سلة الطلب (1)", exact: true })).toBeVisible();
  await page.goto("/retailer/cart");
  await expect(page.getByRole("region", { name: "أصناف سلة الطلب" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: productName })).toBeVisible();
  const submit = page.getByRole("button", { name: "تأكيد الطلب", exact: true });
  await expect(submit).toBeEnabled();
  await captureMobile(page, info, "04-cart");
  await submit.click();
  await expect(page.getByText("تم تأكيد الطلب.", { exact: true })).toBeVisible();

  await page.goto("/retailer/rewards");
  await expect(page.getByRole("heading", { name: "محفظة المكافآت" })).toBeVisible();
  await captureMobile(page, info, "05-rewards");
  await page.goto("/retailer/statements");
  const statement = page.locator('main a[href$="/invoice"]').first();
  await expect(statement).toBeVisible();
  await captureMobile(page, info, "06-statements");
  await statement.click();
  await expect(page.getByRole("button", { name: "طباعة بيان الطلب" })).toBeVisible();
  await captureMobile(page, info, "07-printable-statement");
});

test("Hasad mobile: real admin catalog", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium-390", "mobile comparison uses the 390px Chrome project and captures 320px as a comparison");
  test.setTimeout(90_000);
  await page.goto("/login?callbackUrl=%2Fadmin%2Fproducts");
  await signInDemo(page, "admin@jit.ps", "/admin/products");
  await expect(page.getByRole("table", { name: "الأصناف والأسعار والحالة" })).toBeVisible();
  await captureMobile(page, info, "08-admin-products");
});
