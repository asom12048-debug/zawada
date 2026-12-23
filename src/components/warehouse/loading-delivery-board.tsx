"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { apiErrorCode, apiErrorMessage } from "@/lib/api-response";
import { idempotencyAttemptFor, type IdempotencyAttempt } from "@/lib/idempotency-attempt";
import { SignaturePad } from "./signature-pad";

type Item = { id: string; name: string; sku: string; quantity: number };
type Card = { orderId: string; fulfillmentId: string; shiftId: string | null; driverId: string; expectedAmount: string; store: string; city: string; warehouseId: string; warehouse: string; status: string; items: Item[] };
type Driver = { id: string; name: string };
type Delivery = { recipientName: string; paymentMethod: "CASH"; amountCollected: number; signatureData: string; proofImageData: string };
type Message = { tone: "success" | "error"; text: string };
type Filter = "ALL" | "PICKED" | "LOADED";
const empty: Delivery = { recipientName: "", paymentMethod: "CASH", amountCollected: 0, signatureData: "", proofImageData: "" };
async function compress(file: File) { if (!file.type.startsWith("image/")) throw new Error("INVALID_IMAGE"); if (file.size > 8 * 1024 * 1024) throw new Error("IMAGE_TOO_LARGE"); const bitmap = await createImageBitmap(file); const max = 1280; const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height)); const canvas = document.createElement("canvas"); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale); const context = canvas.getContext("2d"); if (!context) { bitmap.close(); throw new Error("IMAGE_PROCESSING_FAILED"); } context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close(); return canvas.toDataURL("image/jpeg", 0.72); }

export function LoadingDeliveryBoard({ cards, drivers }: { cards: Card[]; drivers: Driver[] }) {
  const router = useRouter(); const [busy, setBusy] = useState<string>(); const [message, setMessage] = useState<Record<string, Message>>({}); const [driver, setDriver] = useState<Record<string, string>>({}); const [delivery, setDelivery] = useState<Record<string, Delivery>>({}); const [filter, setFilter] = useState<Filter>("ALL"); const [query, setQuery] = useState(""); const attempts = useRef<Record<string, IdempotencyAttempt>>({});
  const counts = useMemo(() => ({ ALL: cards.length, PICKED: cards.filter((card) => card.status === "PICKED").length, LOADED: cards.filter((card) => card.status === "LOADED").length }), [cards]);
  const visibleCards = useMemo(() => cards.filter((card) => { const term = query.trim().toLocaleLowerCase("ar"); return (filter === "ALL" || card.status === filter) && (!term || card.store.toLocaleLowerCase("ar").includes(term) || card.city.toLocaleLowerCase("ar").includes(term) || card.orderId.toLowerCase().includes(term)); }), [cards, filter, query]);
  function patch(id: string, values: Partial<Delivery>, expectedAmount: string) { const initial = { ...empty, amountCollected: Number(expectedAmount) }; setDelivery((current) => ({ ...current, [id]: { ...(current[id] ?? initial), ...values } })); }
  async function call(orderId: string, action: "load" | "deliver", payload: Record<string, unknown>) {
    if (busy) return; setBusy(orderId); setMessage((current) => ({ ...current, [orderId]: { tone: "success", text: "" } }));
    try {
      const slot = `${orderId}:${action}`;
      const storageKey = `zawada-delivery-attempt:${slot}`;
      const signature = JSON.stringify(payload);
      let saved: IdempotencyAttempt | null = null;
      try { saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null"); } catch {}
      const attempt = idempotencyAttemptFor(attempts.current[slot] ?? saved, signature, () => crypto.randomUUID());
      attempts.current[slot] = attempt;
      try { sessionStorage.setItem(storageKey, JSON.stringify(attempt)); } catch {}
      const response = await fetch(`/api/admin/warehouse/orders/${orderId}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, idempotencyKey: attempt.key }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = apiErrorCode(result);
        const text = code === "PROOF_REQUIRED" ? "التوقيع وصورة التسليم مطلوبان." : code === "INVALID_STATE" ? "تغيرت حالة الطلب ولا تسمح بهذه العملية." : code === "DRIVER_SHIFT_REQUIRED" ? "يجب أن تكون لدى السائق وردية مفتوحة قبل استلام العهدة." : code === "INVALID_PAYMENT" ? "راجع طريقة الدفع والمبلغ المحصل." : code === "ORDER_NOT_FOUND" || code === "P2025" ? "لم يعد الطلب موجودًا أو لم يعد متاحًا للتنفيذ." : code === "FORBIDDEN" ? "لا تملك الصلاحية اللازمة لتنفيذ هذه العملية." : code === "VALIDATION_ERROR" ? "بيانات التحميل أو إثبات التسليم غير صالحة." : apiErrorMessage(result, "تعذر تنفيذ العملية. لم يتم تسجيل أي تغيير.");
        setMessage((current) => ({ ...current, [orderId]: { tone: "error", text } })); return;
      }
      delete attempts.current[slot];
      try { sessionStorage.removeItem(storageKey); } catch {}
      if (action === "load") {
        const assigned = await fetch("/api/driver/assign-shift", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ driverId: String(payload.driverId), orderIds: [orderId] }),
        });
        const assignmentResult = await assigned.json().catch(() => ({}));
        if (!assigned.ok) {
          setMessage((current) => ({ ...current, [orderId]: { tone: "error", text: apiErrorMessage(assignmentResult, "تم التحميل، لكن تعذر ربط الطلب بوردية السائق. استخدم خيار إعادة الربط الظاهر للطلب.") } }));
          router.refresh();
          return;
        }
      }
      setMessage((current) => ({ ...current, [orderId]: { tone: "success", text: action === "load" ? "تم التحميل وربط الطلب بوردية السائق." : "تم حفظ التوقيع والصورة وتوثيق التسليم." } })); router.refresh();
    } catch { setMessage((current) => ({ ...current, [orderId]: { tone: "error", text: "تعذر الاتصال بالخدمة. لم يتم تأكيد العملية ويمكن إعادة المحاولة بأمان." } })); } finally { setBusy(undefined); }
  }
  async function retryShiftAssignment(orderId: string, driverId: string) {
    if (busy || !driverId) return;
    setBusy(orderId);
    try {
      const response = await fetch("/api/driver/assign-shift", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ driverId, orderIds: [orderId] }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage((current) => ({ ...current, [orderId]: { tone: "error", text: apiErrorMessage(result, "تعذر ربط الطلب بوردية السائق.") } }));
        return;
      }
      setMessage((current) => ({ ...current, [orderId]: { tone: "success", text: "تم ربط الطلب بوردية السائق." } }));
      router.refresh();
    } catch {
      setMessage((current) => ({ ...current, [orderId]: { tone: "error", text: "تعذر الاتصال. لم يتم تأكيد الربط." } }));
    } finally {
      setBusy(undefined);
    }
  }
  return <div className="delivery-workspace"><section className="delivery-summary"><button type="button" className={filter === "ALL" ? "active" : ""} onClick={() => setFilter("ALL")}><span>الكل</span><strong>{counts.ALL}</strong></button><button type="button" className={filter === "PICKED" ? "active" : ""} onClick={() => setFilter("PICKED")}><span>جاهز للتحميل</span><strong>{counts.PICKED}</strong></button><button type="button" className={filter === "LOADED" ? "active" : ""} onClick={() => setFilter("LOADED")}><span>بانتظار الإثبات</span><strong>{counts.LOADED}</strong></button></section><div className="delivery-toolbar"><label className="sr-only" htmlFor="delivery-search">بحث في طلبات التحميل</label><input id="delivery-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالمتجر أو المنطقة أو رقم الطلب"/><span>يعرض {visibleCards.length} من {cards.length}</span></div><div className="fulfillment-board">{visibleCards.map((card) => { const data = delivery[card.orderId] ?? { ...empty, amountCollected: Number(card.expectedAmount) }; const loaded = card.status === "LOADED"; const currentMessage = message[card.orderId]; return <article className="fulfillment-card" key={card.orderId}><header><div><span className="badge badge-info">طلب {card.orderId.slice(-8)}</span><h3>{card.store}</h3><small>{card.city} · {card.warehouse}</small></div><span className={loaded ? "badge badge-success" : "badge badge-warning"}>{loaded ? "محمّل وبانتظار الإثبات" : "جاهز للتحميل"}</span></header><div className="fulfillment-items">{card.items.map((item) => <div key={item.id}><span><strong>{item.name}</strong><small>{item.sku}</small></span><b>{item.quantity.toLocaleString("ar-PS-u-nu-latn")}</b></div>)}</div>{!loaded ? <div className="delivery-fields"><div><label htmlFor={`driver-${card.orderId}`}>السائق المستلم</label><select id={`driver-${card.orderId}`} disabled={busy === card.orderId} value={driver[card.orderId] || ""} onChange={(event) => setDriver((current) => ({ ...current, [card.orderId]: event.target.value }))}><option value="">اختر السائق</option>{drivers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><button type="button" className="btn btn-primary" disabled={busy === card.orderId || !driver[card.orderId]} onClick={() => call(card.orderId, "load", { driverId: driver[card.orderId], warehouseId: card.warehouseId })}>{busy === card.orderId ? "جارٍ إصدار العهدة..." : "تأكيد التحميل والعهدة"}</button></div> : !card.shiftId ? <div className="delivery-fields"><p>تم تحميل البضاعة، لكن الطلب غير مرتبط بعد بوردية سائق.</p><div><label htmlFor={`reattach-driver-${card.orderId}`}>السائق</label><select id={`reattach-driver-${card.orderId}`} disabled={busy === card.orderId} value={driver[card.orderId] || card.driverId || ""} onChange={(event) => setDriver((current) => ({ ...current, [card.orderId]: event.target.value }))}><option value="">اختر السائق</option>{drivers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><button type="button" className="btn btn-primary" disabled={busy === card.orderId || !(driver[card.orderId] || card.driverId)} onClick={() => retryShiftAssignment(card.orderId, driver[card.orderId] || card.driverId)}>{busy === card.orderId ? "جارٍ الربط..." : "ربط الطلب بوردية السائق"}</button></div> : <div className="delivery-proof"><div className="delivery-fields"><div><label htmlFor={`recipient-${card.orderId}`}>اسم المستلم</label><input id={`recipient-${card.orderId}`} value={data.recipientName} onChange={(event) => patch(card.orderId, { recipientName: event.target.value }, card.expectedAmount)}/></div><div role="group" aria-label="طريقة الدفع"><span>طريقة الدفع</span><strong>نقدًا</strong><small>التسليم الإداري الحالي يقيد التحصيل النقدي فقط.</small></div><div><label htmlFor={`amount-${card.orderId}`}>المبلغ النقدي المستحق والمحصل</label><input id={`amount-${card.orderId}`} type="number" min="0" step="0.01" value={data.amountCollected} readOnly aria-readonly="true"/><small>القيمة المطلوبة من الطلب: <bdi>{card.expectedAmount}</bdi> شيكل</small></div></div><SignaturePad value={data.signatureData} onChange={(signatureData) => patch(card.orderId, { signatureData }, card.expectedAmount)}/><div className="proof-photo"><label htmlFor={`proof-${card.orderId}`}>صورة إثبات التسليم</label><input id={`proof-${card.orderId}`} type="file" accept="image/*" capture="environment" disabled={busy === card.orderId} onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; try { patch(card.orderId, { proofImageData: await compress(file) }, card.expectedAmount); setMessage((current) => ({ ...current, [card.orderId]: { tone: "success", text: "تم تجهيز الصورة للحفظ." } })); } catch { setMessage((current) => ({ ...current, [card.orderId]: { tone: "error", text: "الصورة غير صالحة أو أكبر من 8 ميجابايت." } })); } }}/>{data.proofImageData && <Image src={data.proofImageData} alt="معاينة صورة إثبات التسليم" width={640} height={480} unoptimized/>}</div><button type="button" className="btn btn-primary" disabled={busy === card.orderId || !data.recipientName.trim() || !data.signatureData || !data.proofImageData || !Number.isFinite(data.amountCollected) || data.amountCollected < 0} onClick={() => call(card.orderId, "deliver", { warehouseId: card.warehouseId, ...data, recipientName: data.recipientName.trim(), items: card.items.map((item) => ({ orderItemId: item.id, deliveredQuantity: item.quantity, returnedQuantity: 0, damagedQuantity: 0 })) })}>{busy === card.orderId ? "جارٍ توثيق التسليم..." : "تأكيد التسليم مع الإثبات"}</button></div>}<footer>{currentMessage?.text && <span className={`form-message ${currentMessage.tone}`} role={currentMessage.tone === "error" ? "alert" : "status"} aria-live="polite">{currentMessage.text}</span>}</footer></article>; })}{visibleCards.length === 0 && <div className="empty-state"><h3>{cards.length ? "لا توجد نتائج مطابقة" : "لا توجد طلبات جاهزة"}</h3><p>{cards.length ? "غيّر الفلتر أو عبارة البحث." : "تظهر الطلبات بعد اكتمال التجهيز."}</p>{(query || filter !== "ALL") && <button type="button" className="btn btn-secondary" onClick={() => { setQuery(""); setFilter("ALL"); }}>مسح البحث والفلاتر</button>}</div>}</div></div>;
}
