import Link from "next/link";
import { loadAgentShopTotals } from "@/lib/field-shop-summary";
import { nis } from "@/lib/money";
import { FieldShopCharts } from "./field-shop-charts";

const count = new Intl.NumberFormat("ar-PS-u-nu-latn");

export async function FieldShopSummary() {
 const agents = await loadAgentShopTotals();
 return <section className="card" aria-labelledby="field-shop-summary-title" style={{ marginBlockEnd: "1rem" }}>
  <div className="section-header"><h2 id="field-shop-summary-title">إجمالي المحلات لكل مندوب</h2><a className="btn btn-secondary" href="/api/field-shops/summary/export">تصدير الملخص (CSV)</a></div>
  <p>الأعداد من كامل سجل المحلات المسجّلة، ولا تتغيّر بفلاتر القائمة أدناه.</p>
  <p>إجمالي المبيعات هو مجموع المبالغ النهائية للطلبات المسلّمة لمحلات كل مندوب، المدفوعة وعلى الحساب. لا يمثّل النقد المحصّل.</p>
  {agents.length > 0 && <FieldShopCharts agents={agents} />}
  {agents.length === 0 ? <p>ما في حسابات مندوبين مسجّلة بعد.</p> : <div style={{ overflowX: "auto" }}>
   <table style={{ width: "100%" }} aria-labelledby="field-shop-summary-title">
    <thead><tr><th scope="col">المندوب</th><th scope="col">إجمالي المحلات</th><th scope="col">مفعّلة</th><th scope="col">بانتظار التفعيل</th><th scope="col">إجمالي المبيعات</th></tr></thead>
    <tbody>{agents.map(agent => <tr key={agent.id}>
     <th scope="row"><Link href={`/admin/field-shops?${new URLSearchParams({ agent: agent.id })}`} prefetch={false}>{agent.name}</Link>{!agent.enabled && <small> (صلاحية موقوفة)</small>}</th>
     <td>{count.format(agent.total)}</td><td>{count.format(agent.activated)}</td><td>{count.format(agent.pending)}</td><td><bdi>{nis(agent.totalSales)}</bdi></td>
    </tr>)}</tbody>
   </table>
  </div>}
 </section>;
}
