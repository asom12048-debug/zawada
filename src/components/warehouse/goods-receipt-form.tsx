"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiData } from "@/lib/api-response";
import { receiptErrorMessage } from "@/lib/operation-error-messages";
import { idempotencyAttemptFor, type IdempotencyAttempt } from "@/lib/idempotency-attempt";

type Option = { id: string; name: string; meta?: string };
type WarehouseOption = Option & { locations: Option[] };
type Line = { productId: string; lotNumber: string; expiresAt: string; acceptedQuantity: number; rejectedQuantity: number; unitCost: number; rejectionReason: string };
type ReceiptResult = { number?: string };
const emptyLine = (): Line => ({ productId: "", lotNumber: "", expiresAt: "", acceptedQuantity: 1, rejectedQuantity: 0, unitCost: 0, rejectionReason: "" });

export function GoodsReceiptForm({ suppliers, products, warehouses }: { suppliers: Option[]; products: Option[]; warehouses: WarehouseOption[] }) {
  const router = useRouter();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const attempt = useRef<IdempotencyAttempt | null>(null);
  const attemptStorageKey = "zawada-goods-receipt-attempt";
  const locations = useMemo(() => warehouses.find(w => w.id === warehouseId)?.locations ?? [], [warehouses, warehouseId]);

  function patch(index: number, value: Partial<Line>) {
    setLines(current => current.map((line, i) => i === index ? { ...line, ...value } : line));
  }

  function remove(index: number) {
    setLines(current => current.length === 1 ? current : current.filter((_, i) => i !== index));
  }

  async function submit(formData: FormData) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const intent = {
        supplierId: String(formData.get("supplierId") ?? ""),
        warehouseId,
        receivingLocationId: String(formData.get("receivingLocationId") ?? ""),
        supplierDocumentNumber: String(formData.get("supplierDocumentNumber") ?? "").trim(),
        notes: String(formData.get("notes") ?? "").trim() || undefined,
        lines: lines.map(line => ({ ...line, expiresAt: line.expiresAt || undefined, rejectionReason: line.rejectionReason.trim() || undefined })),
      };
      const signature = JSON.stringify(intent);
      let saved: IdempotencyAttempt | null = null;
      try { saved = JSON.parse(sessionStorage.getItem(attemptStorageKey) ?? "null"); } catch {}
      const currentAttempt = idempotencyAttemptFor(attempt.current ?? saved, signature, () => crypto.randomUUID());
      attempt.current = currentAttempt;
      try { sessionStorage.setItem(attemptStorageKey, JSON.stringify(currentAttempt)); } catch {}
      const payload = { ...intent, idempotencyKey: currentAttempt.key };
      const response = await fetch("/api/admin/warehouse/receipts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(receiptErrorMessage(result));
        return;
      }
      const data = apiData<ReceiptResult>(result);
      setMessage(`تم ترحيل سند الاستلام ${data.number ?? ""} وتحديث المخزون.`);
      setLines([emptyLine()]);
      attempt.current = null;
      try { sessionStorage.removeItem(attemptStorageKey); } catch {}
      router.refresh();
    } catch {
      setMessage("تعذر الاتصال بالخدمة. لم يتم ترحيل الاستلام.");
    } finally {
      setBusy(false);
    }
  }

  if (!warehouses.length) return <div className="inline-alert danger">أنشئ مستودعًا أولًا قبل إدخال الاستلام.</div>;
  if (!suppliers.length) return <div className="inline-alert danger">أضف موردًا أولًا قبل إدخال الاستلام.</div>;

  return (
    <form className="receipt-form" action={submit}>
      <div className="receipt-header-fields">
        <div><label htmlFor="receipt-supplier">المورد</label><select id="receipt-supplier" name="supplierId" required defaultValue=""><option value="" disabled>اختر المورد</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label htmlFor="receipt-warehouse">المستودع</label><select id="receipt-warehouse" required value={warehouseId} onChange={e => setWarehouseId(e.target.value)}>{warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        <div><label htmlFor="receipt-location">منطقة الاستلام</label><select id="receipt-location" name="receivingLocationId" required disabled={!locations.length}>{locations.map(l => <option key={l.id} value={l.id}>{l.name} ({l.meta})</option>)}</select></div>
        <div><label htmlFor="receipt-document">رقم فاتورة/إرسالية المورد</label><input id="receipt-document" name="supplierDocumentNumber" required maxLength={80} dir="ltr"/></div>
      </div>
      {!locations.length && <p className="inline-alert danger">المستودع المحدد لا يحتوي على منطقة استلام فعالة.</p>}
      <div className="receipt-lines">
        {lines.map((line, index) => (
          <fieldset key={index} className="receipt-line">
            <legend>الصنف {index + 1}</legend>
            <div><label htmlFor={`receipt-product-${index}`}>المنتج</label><select id={`receipt-product-${index}`} required value={line.productId} onChange={e => patch(index, { productId: e.target.value })}><option value="" disabled>اختر المنتج</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} · {p.meta}</option>)}</select></div>
            <div><label htmlFor={`receipt-lot-${index}`}>رقم التشغيلة</label><input id={`receipt-lot-${index}`} required value={line.lotNumber} onChange={e => patch(index, { lotNumber: e.target.value })} dir="ltr"/></div>
            <div><label htmlFor={`receipt-expiry-${index}`}>تاريخ الانتهاء</label><input id={`receipt-expiry-${index}`} type="date" value={line.expiresAt} onChange={e => patch(index, { expiresAt: e.target.value })}/></div>
            <div><label htmlFor={`receipt-accepted-${index}`}>الكمية المقبولة</label><input id={`receipt-accepted-${index}`} type="number" min="0" step="1" required value={line.acceptedQuantity} onChange={e => patch(index, { acceptedQuantity: Number(e.target.value) })}/></div>
            <div><label htmlFor={`receipt-rejected-${index}`}>الكمية المرفوضة</label><input id={`receipt-rejected-${index}`} type="number" min="0" step="1" value={line.rejectedQuantity} onChange={e => patch(index, { rejectedQuantity: Number(e.target.value) })}/></div>
            <div><label htmlFor={`receipt-cost-${index}`}>تكلفة الوحدة بالشيكل</label><input id={`receipt-cost-${index}`} type="number" min="0" step="0.0001" required value={line.unitCost} onChange={e => patch(index, { unitCost: Number(e.target.value) })}/></div>
            {line.rejectedQuantity > 0 && <div className="line-wide"><label htmlFor={`receipt-reason-${index}`}>سبب الرفض</label><input id={`receipt-reason-${index}`} required value={line.rejectionReason} onChange={e => patch(index, { rejectionReason: e.target.value })}/></div>}
            <button type="button" className="btn btn-danger-outline" disabled={busy} onClick={() => remove(index)}>حذف الصنف</button>
          </fieldset>
        ))}
      </div>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setLines(current => [...current, emptyLine()])}>+ إضافة صنف</button>
      <div><label htmlFor="receipt-notes">ملاحظات الاستلام (اختياري)</label><textarea id="receipt-notes" name="notes" rows={3} maxLength={500}/></div>
      <div className="warehouse-form-actions"><button className="btn btn-primary" disabled={busy || !locations.length}>{busy ? "جارٍ الترحيل..." : "ترحيل الاستلام وتحديث المخزون"}</button><span aria-live="polite">{message}</span></div>
    </form>
  );
}
