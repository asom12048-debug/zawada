import { expect, test, type Page, type TestInfo } from "@playwright/test";

const product={id:"visual-product",name:"زيت نباتي ١٫٥ لتر",category:"مواد تموينية",unitSize:"كرتونة",wholesalePrice:"48",discountPercentage:"8",cashbackPercentage:"2",netPrice:"44.16"};
const insights={wallet:"100",streak:2,todayOrders:1,dailyOrderLimit:8,todaySpend:"70",maxDailySpend:"500",remainingDailySpend:"430",recommendations:[],message:"بيانات اختبار بصري"};
async function mockCatalog(page:Page){await page.route("**/api/retailer/insights",route=>route.fulfill({json:{ok:true,data:insights,requestId:"visual-insights"}}));await page.route("**/api/products",route=>route.fulfill({json:{ok:true,data:[product],requestId:"visual-products"}}));}
async function assertNoPageOverflow(page:Page){const overflow=await page.evaluate(()=>({document:document.documentElement.scrollWidth-document.documentElement.clientWidth,body:document.body.scrollWidth-document.body.clientWidth}));expect(overflow.document).toBeLessThanOrEqual(1);expect(overflow.body).toBeLessThanOrEqual(1);}
async function attachScreenshot(page:Page,testInfo:TestInfo,name:string){
 await page.evaluate(()=>document.fonts.ready);
 const path=testInfo.outputPath(`${name}.png`);
 await page.screenshot({path,fullPage:true,animations:"disabled",caret:"hide",scale:"css"});
 await testInfo.attach(name,{path,contentType:"image/png"});
}

test.describe("visual regression matrix",()=>{
 test.skip(process.env.VISUAL_REGRESSION!=="1","Visual regression runs only in its dedicated workflow");
 test("catalog layout, Arabic font and responsive integrity",async({page},testInfo)=>{await mockCatalog(page);await page.goto("/catalog-e2e");await expect(page.getByRole("heading",{level:1,name:"جهّز طلبك"})).toBeVisible();await expect(page.getByText(product.name,{exact:true})).toBeVisible();await page.evaluate(()=>document.fonts.ready);const root=page.locator("body");await expect(root).toHaveCSS("direction","rtl");const family=await root.evaluate(element=>getComputedStyle(element).fontFamily);expect(family.toLowerCase()).toContain("plex");await assertNoPageOverflow(page);await attachScreenshot(page,testInfo,"catalog");});
 test("storefront stays usable offline and recovers when the connection returns",async({page})=>{
  let attempts=0;
  await page.route("**/api/products",route=>route.fulfill({json:{ok:true,data:[product],requestId:"visual-products"}}));
  await page.route("**/api/retailer/insights",route=>{
   attempts+=1;
   return attempts===1
    ? route.abort("failed")
    : route.fulfill({json:{ok:true,data:insights,requestId:"visual-insights-recovered"}});
  });
  await page.goto("/catalog-e2e");
  await expect(page.locator(".inline-alert[role=\"alert\"]")).toContainText("تعذر تحميل بيانات المتجر");
  await expect(page.getByRole("heading",{level:1,name:"جهّز طلبك"})).toBeVisible();
  await expect(page.getByText(product.name,{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"إعادة المحاولة"}).click();
  await expect(page.getByText(insights.message,{exact:true})).toBeVisible();
  await expect(page.locator(".inline-alert[role=\"alert\"]")).toHaveCount(0);
  await assertNoPageOverflow(page);
 });
 test("shared shell, navigation and wide table containment",async({page},testInfo)=>{await page.goto("/shell-e2e");await expect(page.getByText("جلسة نشطة",{exact:true})).toBeVisible();await assertNoPageOverflow(page);const table=page.getByTestId("wide-table-region");await expect(table).toBeVisible();const dimensions=await table.evaluate(element=>({clientWidth:element.clientWidth,scrollWidth:element.scrollWidth,overflowX:getComputedStyle(element).overflowX}));expect(dimensions.overflowX).toBe("auto");if(testInfo.project.use.viewport&&testInfo.project.use.viewport.width<=780)expect(dimensions.scrollWidth).toBeGreaterThan(dimensions.clientWidth);await attachScreenshot(page,testInfo,"shell");});
 test("retailer shell and storefront layout",async({page},testInfo)=>{
  await mockCatalog(page);
  await page.goto("/catalog-e2e");
  await expect(page.getByRole("heading",{level:1,name:"جهّز طلبك"})).toBeVisible();
  const mobileWidth=(page.viewportSize()?.width??1280)<=780;
  if(mobileWidth){
   await expect(page.getByRole("navigation",{name:"التنقل السريع"})).toBeVisible();
  }else{
   await expect(page.getByRole("navigation",{name:"التنقل الرئيسي"})).toBeVisible();
  }
  await expect(page.getByText(product.name,{exact:true})).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  await assertNoPageOverflow(page);
  await attachScreenshot(page,testInfo,"retailer-workspace");
 });
 for(const kind of ["admin","accounting","field"] as const){
  test(`${kind} workspace shell and navigation`,async({page},testInfo)=>{
   await page.goto(`/shell-e2e/operations?kind=${kind}`);
   await expect(page.getByRole("heading",{level:1,name:"واجهة اختبار الجوال"})).toBeVisible();
   const mobile=(page.viewportSize()?.width??1280)<=780;
   if(mobile){
    const menuToggle = kind === "admin"
      ? page.getByRole("button", { name: "القائمة" })
      : page.getByRole("navigation", { name: kind === "accounting" ? "التنقل المالي" : "التنقل الميداني" }).getByRole("button", { name: "القائمة" });
    await expect(menuToggle).toBeVisible();
    // Use the keyboard so the Next.js development portal cannot intercept a pointer click.
    await menuToggle.focus();
    await menuToggle.press("Enter");
    await expect(menuToggle).toHaveAttribute("aria-expanded", "true");
   }
   await expect(page.locator("#workspace-navigation")).toBeVisible();
   await expect(page.locator("#workspace-navigation").getByRole("navigation", { name: "التنقل الرئيسي" })).toBeVisible();
   await assertNoPageOverflow(page);
   await attachScreenshot(page,testInfo,`${kind}-workspace`);
  });
 }

});
