import { chartWidths, summarizeShopChart, type ShopChartCounts } from "@/lib/field-shop-chart";
import "./field-shop-charts.css";

const count = new Intl.NumberFormat("ar-PS-u-nu-latn");
type ChartRow = ShopChartCounts & { id: string; name: string };

function ActivationBar({ values, scale }: { values: ShopChartCounts; scale: bigint }) {
 const widths = chartWidths(values, scale);
 return <div className="shop-chart-track" aria-hidden="true">
  <span className="shop-chart-active" style={{ inlineSize: `${widths.activated}%` }} />
  <span className="shop-chart-pending" style={{ inlineSize: `${widths.pending}%` }} />
 </div>;
}

function ActivationLabels({ values }: { values: ShopChartCounts }) {
 return <p className="shop-chart-labels"><span>مفعّلة: <bdi>{count.format(values.activated)}</bdi></span><span>بانتظار التفعيل: <bdi>{count.format(values.pending)}</bdi></span></p>;
}

export function FieldShopCharts({ agents }: { agents: readonly ChartRow[] }) {
 const summary = summarizeShopChart(agents);
 if (summary.total === 0n) return <p>ما في محلات مسجّلة لعرضها في الرسوم بعد.</p>;
 return <div className="shop-summary-charts">
  <figure aria-labelledby="shop-chart-overall" className="shop-chart-panel">
   <figcaption id="shop-chart-overall">حالة التفعيل لجميع المحلات</figcaption>
   <p>إجمالي المحلات: <strong>{count.format(summary.total)}</strong></p>
   <ActivationBar values={summary} scale={summary.total} />
   <ActivationLabels values={summary} />
  </figure>
  <figure aria-labelledby="shop-chart-agents" className="shop-chart-panel">
   <figcaption id="shop-chart-agents">حالة المحلات حسب المندوب المسجِّل</figcaption>
   <p>مقياس الأشرطة: من صفر إلى {count.format(summary.largest)} محل. التفاصيل الرقمية في الجدول أدناه.</p>
   <ul className="shop-chart-rows">{agents.map(agent => <li key={agent.id}>
    <p><strong>{agent.name}</strong></p>
    <ActivationBar values={agent} scale={summary.largest} />
    <ActivationLabels values={agent} />
   </li>)}</ul>
  </figure>
 </div>;
}
