import { chartWidths } from "@/lib/field-shop-chart";
import { loadMonthlyShopRegistrations } from "@/lib/monthly-shop-registrations";
import "./field-shop-charts.css";
import "./monthly-shop-registration-chart.css";

const count = new Intl.NumberFormat("ar-PS-u-nu-latn");
const monthLabel = new Intl.DateTimeFormat("ar-PS-u-nu-latn", { calendar: "gregory", month: "long", year: "numeric", timeZone: "UTC" });

export async function MonthlyShopRegistrationChart() {
 const months = await loadMonthlyShopRegistrations();
 const peak = months.reduce((max, point) => point.registrations > max ? point.registrations : max, 0n);
 return <section className="card monthly-shop-registrations" aria-labelledby="monthly-shop-title" dir="rtl">
  <h2 id="monthly-shop-title">نمو تسجيل المحلات شهريًا</h2>
  <p>عدد المحلات الجديدة المسجّلة عبر المندوبين في آخر ١٢ شهرًا، حسب تاريخ التسجيل بتوقيت فلسطين. الشهر الحالي غير مكتمل.</p>
  {peak === 0n && <p>ما في تسجيلات خلال الفترة المعروضة.</p>}
  <figure className="shop-chart-panel">
   <figcaption>التسجيلات الجديدة: من الأقدم إلى الأحدث</figcaption>
   <ol className="shop-chart-rows monthly-shop-rows">{months.map(point => {
    const width = chartWidths({ activated: point.registrations, pending: 0n }, peak).activated;
    return <li key={point.month} className={point.current ? "monthly-shop-current" : undefined}>
     <div className="monthly-shop-label"><time dateTime={point.month}>{monthLabel.format(new Date(`${point.month}-01T00:00:00Z`))}</time>{point.current && <small>حتى اليوم</small>}</div>
     <div className="shop-chart-track" aria-hidden="true"><span className="shop-chart-active" style={{ inlineSize: `${width}%` }} /></div>
     <bdi className="monthly-shop-count">{count.format(point.registrations)}</bdi>
    </li>;
   })}</ol>
  </figure>
 </section>;
}
