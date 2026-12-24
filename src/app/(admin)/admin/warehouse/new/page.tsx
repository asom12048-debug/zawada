import { WarehouseCreateForm } from "@/components/warehouse/warehouse-create-form";

export default function NewWarehousePage() {
  return <main className="warehouse-page"><div className="section-header"><div><p className="eyebrow">إعداد المستودع</p><h1>إنشاء مستودع جديد</h1><p>سينشئ النظام تلقائيًا مناطق الاستلام والتخزين والتجهيز والتحميل والحجر والتالف.</p></div></div><section className="card"><WarehouseCreateForm /></section></main>;
}
