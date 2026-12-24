import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { nis } from "@/lib/money";
import { ReportActions } from "@/components/warehouse/report-actions";
import { CollectionChart } from "@/components/warehouse/collection-chart";
import { PaymentMethodChart } from "@/components/warehouse/payment-method-chart";
import { PaymentTrendChart } from "@/components/warehouse/payment-trend-chart";

export const dynamic = "force-dynamic";
const pay = { CASH: "نقدًا", BANK_TRANSFER: "تحويل بنكي", CREDIT: "آجل معتمد" } as const;
type Pay = keyof typeof pay;
const iso = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron" }).format(date);
function dateOf(value: string | undefined, fallback: string) { return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00+02:00`).getTime()) ? value : fallback; }

export default async function Report({ searchParams }: { searchParams: Promise<{ date?: string; startDate?: string; endDate?: string; warehouseId?: string; paymentMethod?: string }> }) {
  const params = await searchParams;
  const today = iso(new Date());
  const defaultEnd = dateOf(params.date, today);
  const startDate = dateOf(params.startDate, defaultEnd);
  const candidate = dateOf(params.endDate, defaultEnd);
  const endDate = candidate < startDate ? startDate : candidate;
  const warehouseId = params.warehouseId || "";
  const paymentMethod = (params.paymentMethod && params.paymentMethod in pay ? params.paymentMethod : "") as Pay | "";
  const rangeStart = new Date(`${startDate}T00:00:00+02:00`);
  const rangeEnd = new Date(`${endDate}T00:00:00+02:00`);
  rangeEnd.setDate(rangeEnd.getDate() + 1);

  const common: Prisma.DeliveryStopWhereInput = {
    deliveredAt: { gte: rangeStart, lt: rangeEnd },
    status: { in: ["DELIVERED", "PARTIALLY_DELIVERED"] },
  };
  const filteredWhere: Prisma.DeliveryStopWhereInput = {
    ...common,
    ...(warehouseId ? { run: { warehouseId } } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
  };

  const [warehouses, allRange, stops] = await Promise.all([
    prisma.warehouse.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.deliveryStop.findMany({ where: common, include: { run: { include: { warehouse: true } }, deliveredItems: true } }),
    prisma.deliveryStop.findMany({ where: filteredWhere, include: { run: { include: { driver: true, warehouse: true } }, order: { include: { retailer: true } }, deliveredItems: { include: { product: true } } }, orderBy: { deliveredAt: "asc" } }),
  ]);

  const collected = stops.reduce((sum, stop) => sum + Number(stop.amountCollected), 0);
  const units = stops.reduce((sum, stop) => sum + stop.deliveredItems.reduce((itemSum, item) => itemSum + item.deliveredQuantity, 0), 0);
  const proofs = stops.filter((stop) => stop.signatureData && stop.proofImageUrl).length;
  const total = allRange.reduce((sum, stop) => sum + Number(stop.amountCollected), 0);
  const comparison = [...allRange.reduce((map, stop) => {
    const row = map.get(stop.run.warehouseId) ?? { id: stop.run.warehouseId, name: stop.run.warehouse.name, deliveries: 0, cash: 0, transfer: 0, credit: 0, total: 0 };
    row.deliveries += 1;
    const amount = Number(stop.amountCollected);
    row.total += amount;
    if (stop.paymentMethod === "CASH") row.cash += amount;
    else if (stop.paymentMethod === "BANK_TRANSFER") row.transfer += amount;
    else if (stop.paymentMethod === "CREDIT") row.credit += amount;
    map.set(stop.run.warehouseId, row);
    return map;
  }, new Map<string, { id: string; name: string; deliveries: number; cash: number; transfer: number; credit: number; total: number }>()).values()].sort((a, b) => b.total - a.total);
  const paymentItems = (["CASH", "BANK_TRANSFER", "CREDIT"] as const).map((key, index) => ({ key, label: pay[key], amount: allRange.filter((stop) => stop.paymentMethod === key).reduce((sum, stop) => sum + Number(stop.amountCollected), 0), deliveries: allRange.filter((stop) => stop.paymentMethod === key).length, color: ["#176b99", "#7b4ab5", "#d39b16"][index] }));
  const dayCount = Math.floor((new Date(`${endDate}T00:00:00+02:00`).getTime() - rangeStart.getTime()) / 86400000) + 1;
  const trend = Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(rangeStart); date.setDate(date.getDate() + index);
    const key = iso(date);
    const rows = stops.filter((stop) => stop.deliveredAt && iso(stop.deliveredAt) === key);
    return { date: key, label: new Intl.DateTimeFormat("ar-PS-u-nu-latn", { month: "numeric", day: "numeric", timeZone: "Asia/Hebron" }).format(date), cash: rows.filter((stop) => stop.paymentMethod === "CASH").reduce((sum, stop) => sum + Number(stop.amountCollected), 0), transfer: rows.filter((stop) => stop.paymentMethod === "BANK_TRANSFER").reduce((sum, stop) => sum + Number(stop.amountCollected), 0), credit: rows.filter((stop) => stop.paymentMethod === "CREDIT").reduce((sum, stop) => sum + Number(stop.amountCollected), 0) };
  });

  return <main className="warehouse-page delivery-report"><header className="report-header"><div><p className="eyebrow">تقرير رقابي</p><h1>إثباتات التسليم</h1><p>من {new Intl.DateTimeFormat("ar-PS-u-nu-latn", { dateStyle: "medium", timeZone: "Asia/Hebron" }).format(rangeStart)} إلى {new Intl.DateTimeFormat("ar-PS-u-nu-latn", { dateStyle: "medium", timeZone: "Asia/Hebron" }).format(new Date(`${endDate}T00:00:00+02:00`))}</p></div><div className="report-brand"><strong>زوّادة</strong><small>{dayCount.toLocaleString("ar")} يوم</small></div></header><section className="report-toolbar no-print"><form className="report-filter-form range-filter"><div><label htmlFor="report-startDate">من تاريخ</label><input id="report-startDate" name="startDate" type="date" defaultValue={startDate} max={endDate}/></div><div><label htmlFor="report-endDate">إلى تاريخ</label><input id="report-endDate" name="endDate" type="date" defaultValue={endDate} min={startDate}/></div><div><label htmlFor="report-warehouseId">المستودع</label><select id="report-warehouseId" name="warehouseId" defaultValue={warehouseId}><option value="">كل المستودعات</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></div><div><label htmlFor="report-paymentMethod">طريقة الدفع</label><select id="report-paymentMethod" name="paymentMethod" defaultValue={paymentMethod}><option value="">كل طرق الدفع</option>{Object.entries(pay).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><button className="btn btn-secondary">تطبيق الفترة</button></form><ReportActions startDate={startDate} endDate={endDate} warehouseId={warehouseId} paymentMethod={paymentMethod}/></section><section className="grid-auto report-metrics"><article className="metric"><span className="metric-label">التسليمات</span><strong className="metric-value">{stops.length}</strong></article><article className="metric"><span className="metric-label">الإثباتات</span><strong className="metric-value">{proofs}</strong></article><article className="metric"><span className="metric-label">الوحدات</span><strong className="metric-value">{units}</strong></article><article className="metric"><span className="metric-label">المحصل</span><strong className="metric-value">{nis(collected)}</strong></article></section><PaymentTrendChart points={trend}/><div className="report-chart-grid"><CollectionChart rows={comparison}/><PaymentMethodChart items={paymentItems}/></div><section className="card"><div className="section-header"><h2>مقارنة المستودعات</h2></div><div className="warehouse-list">{comparison.map((warehouse) => <div className="warehouse-row" key={warehouse.id}><div><strong>{warehouse.name}</strong><small>{warehouse.deliveries} عملية · حصة {total ? (warehouse.total / total * 100).toFixed(1) : 0}%</small></div><strong>{nis(warehouse.total)}</strong></div>)}</div></section><section className="proof-report-list">{stops.map((stop) => <article className="proof-report-card" key={stop.id}><header><div><span className="badge badge-success">{stop.status === "DELIVERED" ? "تسليم كامل" : "تسليم جزئي"}</span><h3>{stop.order.retailer.shopName}</h3><small>{stop.run.warehouse.name} · {stop.run.driver.name} · {stop.paymentMethod ? pay[stop.paymentMethod] : "غير مسجل"}</small></div><strong>{nis(stop.amountCollected)}</strong></header></article>)}</section></main>;
}
