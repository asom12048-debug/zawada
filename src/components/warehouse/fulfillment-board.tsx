"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelPendingOrder } from "@/app/(admin)/admin/warehouse/fulfillment/actions";
import { apiErrorCode, apiErrorMessage } from "@/lib/api-response";
import { idempotencyAttemptFor, type IdempotencyAttempt } from "@/lib/idempotency-attempt";

type OrderCard = { id: string; store: string; city: string; createdAt: string; status: string; fulfillmentStatus?: string; warehouseId?: string; items: { name: string; sku: string; quantity: number }[] };
type Warehouse = { id: string; name: string };
type Filter = "ALL" | "WAITING" | "RESERVED" | "PICKED";

function stage(order: OrderCard): Exclude<Filter, "ALL"> {
  if (order.fulfillmentStatus === "PICKED") return "PICKED";
  if (order.fulfillmentStatus === "RESERVED" || order.fulfillmentStatus === "PICKING") return "RESERVED";
  return "WAITING";
}

export function FulfillmentBoard({ orders, warehouses }: { orders: OrderCard[]; warehouses: Warehouse[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [messages, setMessages] = useState<Record<string, { tone: "success" | "error"; text: string }>>({});
  const [warehouseByOrder, setWarehouseByOrder] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const attempts = useRef<Record<string, IdempotencyAttempt>>({});

  const counts = useMemo(() => ({ ALL: orders.length, WAITING: orders.filter((order) => stage(order) === "WAITING").length, RESERVED: orders.filter((order) => stage(order) === "RESERVED").length, PICKED: orders.filter((order) => stage(order) === "PICKED").length }), [orders]);
  const visibleOrders = useMemo(() => orders.filter((order) => { const matchesStage = filter === "ALL" || stage(order) === filter; const term = query.trim().toLocaleLowerCase("ar"); const matchesSearch = !term || order.store.toLocaleLowerCase("ar").includes(term) || order.city.toLocaleLowerCase("ar").includes(term) || order.id.toLowerCase().includes(term) || order.items.some((item) => item.name.toLocaleLowerCase("ar").includes(term) || item.sku.toLowerCase().includes(term)); return matchesStage && matchesSearch; }), [filter, orders, query]);

  async function cancel(orderId: string, form: HTMLFormElement) {
    if (busy) return;
    const reason = String(new FormData(form).get("reason") ?? "");
    setBusy(orderId);
    try {
      const result = await cancelPendingOrder(orderId, reason);
      setMessages((value) => ({ ...value, [orderId]: { tone: result.ok ? "success" : "error", text: result.message } }));
      if (result.ok) router.refresh();
    } catch { setMessages((value) => ({ ...value, [orderId]: { tone: "error", text: "تعذر الاتصال بالخدمة. حدّث الصفحة وتحقق من حالة الطلب." } })); } finally { setBusy(undefined); }
  }

  async function act(orderId: string, action: "reserve" | "pick") {
    if (busy) return;
    const warehouseId = warehouseByOrder[orderId] || orders.find((order) => order.id === orderId)?.warehouseId || warehouses[0]?.id;
    if (!warehouseId) { setMessages((value) => ({ ...value, [orderId]: { tone: "error", text: "لا يوجد مستودع فعال لتنفيذ الطلب." } })); return; }
    setBusy(orderId); setMessages((value) => ({ ...value, [orderId]: { tone: "success", text: "" } }));
    try {
      const storageKey = `zawada-fulfillment-attempt:${orderId}:${action}`;
      const slot = `${orderId}:${action}`;
      const intent = { warehouseId };
      const signature = JSON.stringify(intent);
      let saved: IdempotencyAttempt | null = null;
      try { saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null"); } catch {}
      const attempt = idempotencyAttemptFor(attempts.current[slot] ?? saved, signature, () => crypto.randomUUID());
      attempts.current[slot] = attempt;
      try { sessionStorage.setItem(storageKey, JSON.stringify(attempt)); } catch {}
      const response = await fetch(`/api/admin/warehouse/orders/${orderId}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...intent, idempotencyKey: attempt.key }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = apiErrorCode(result);
        const text = code === "INSUFFICIENT_STOCK" ? "المخزون غير كافٍ لتنفيذ الطلب بالكميات المطلوبة." : code === "INVALID_STATE" ? "تغيرت حالة الطلب ولا تسمح بهذه العملية. حدّث الصفحة وراجع الحالة." : code === "ORDER_NOT_FOUND" || code === "P2025" ? "لم يعد الطلب موجودًا أو لم يعد متاحًا للتنفيذ." : code === "FORBIDDEN" ? "لا تملك الصلاحية اللازمة لتنفيذ هذه العملية." : code === "VALIDATION_ERROR" ? "بيانات عملية التجهيز غير صالحة. راجع المستودع والطلب." : apiErrorMessage(result, "تعذر تنفيذ العملية. لم يتم تسجيل تغيير على الطلب.");
        setMessages((value) => ({ ...value, [orderId]: { tone: "error", text } })); return;
      }
      delete attempts.current[slot];
      try { sessionStorage.removeItem(storageKey); } catch {}
      setMessages((value) => ({ ...value, [orderId]: { tone: "success", text: action === "reserve" ? "تم حجز المخزون بنجاح." : "تم تجهيز الطلب ونقل الكميات إلى منطقة الجاهز." } })); router.refresh();
    } catch { setMessages((value) => ({ ...value, [orderId]: { tone: "error", text: "تعذر الاتصال بالخدمة. لم يتم تأكيد العملية ويمكن إعادة المحاولة بأمان." } })); } finally { setBusy(undefined); }
  }

  return <div className="fulfillment-workspace"><section className="fulfillment-summary" aria-label="ملخص مراحل التجهيز"><button type="button" className={filter === "ALL" ? "active" : ""} onClick={() => setFilter("ALL")}><span>الكل</span><strong>{counts.ALL}</strong></button><button type="button" className={filter === "WAITING" ? "active" : ""} onClick={() => setFilter("WAITING")}><span>بانتظار الحجز</span><strong>{counts.WAITING}</strong></button><button type="button" className={filter === "RESERVED" ? "active" : ""} onClick={() => setFilter("RESERVED")}><span>محجوز</span><strong>{counts.RESERVED}</strong></button><button type="button" className={filter === "PICKED" ? "active" : ""} onClick={() => setFilter("PICKED")}><span>جاهز للتحميل</span><strong>{counts.PICKED}</strong></button></section><div className="fulfillment-toolbar"><label htmlFor="fulfillment-search" className="sr-only">بحث في طلبات التجهيز</label><input id="fulfillment-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالمتجر أو المنطقة أو الصنف أو رقم الطلب" /><span>يعرض {visibleOrders.length} من {orders.length}</span></div><div className="fulfillment-board">{visibleOrders.map((order) => { const reserved = stage(order) === "RESERVED"; const picked = stage(order) === "PICKED"; const message = messages[order.id]; return <article className="fulfillment-card" key={order.id}><header><div><span className="badge badge-info">طلب {order.id.slice(-8)}</span><h3>{order.store}</h3><small>{order.city} · {new Date(order.createdAt).toLocaleString("ar-PS-u-nu-latn")}</small></div><span className={picked ? "badge badge-success" : reserved ? "badge badge-warning" : "badge"}>{picked ? "جاهز للتحميل" : reserved ? "محجوز" : "بانتظار الحجز"}</span></header><div className="fulfillment-items">{order.items.map((item) => <div key={item.sku}><span><strong>{item.name}</strong><small>{item.sku}</small></span><b>{item.quantity.toLocaleString("ar-PS-u-nu-latn")}</b></div>)}</div>{!reserved && !picked && <div><label htmlFor={`warehouse-${order.id}`}>مستودع التنفيذ</label><select id={`warehouse-${order.id}`} disabled={busy === order.id} value={warehouseByOrder[order.id] || warehouses[0]?.id || ""} onChange={(event) => setWarehouseByOrder((value) => ({ ...value, [order.id]: event.target.value }))}>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></div>}<footer>{!reserved && !picked && <button type="button" className="btn btn-primary" disabled={busy === order.id || warehouses.length === 0} onClick={() => act(order.id, "reserve")}>{busy === order.id ? "جارٍ الحجز..." : "حجز المخزون"}</button>}{reserved && <button type="button" className="btn btn-primary" disabled={busy === order.id} onClick={() => act(order.id, "pick")}>{busy === order.id ? "جارٍ التجهيز..." : "تأكيد تجهيز الطلب"}</button>}{picked && <span className="badge badge-success">✓ مكتمل وجاهز للتحميل</span>}{message?.text && <span className={`form-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"} aria-live="polite">{message.text}</span>}</footer>{!reserved && !picked && !order.fulfillmentStatus && order.status === "PENDING_PROCUREMENT" && <details><summary>إلغاء الطلب</summary><form onSubmit={(event) => { event.preventDefault(); void cancel(order.id, event.currentTarget); }}><label>سبب الإلغاء<input name="reason" required minLength={5} maxLength={300} /></label><button type="submit" className="btn btn-secondary" disabled={busy === order.id}>تأكيد الإلغاء</button></form></details>}</article>; })}{visibleOrders.length === 0 && <div className="empty-state"><h3>{orders.length ? "لا توجد نتائج مطابقة" : "لا توجد طلبات للتجهيز"}</h3><p>{orders.length ? "غيّر الفلتر أو عبارة البحث لعرض طلبات أخرى." : "ستظهر الطلبات الجديدة هنا فور إنشائها."}</p>{(query || filter !== "ALL") && <button type="button" className="btn btn-secondary" onClick={() => { setQuery(""); setFilter("ALL"); }}>مسح البحث والفلاتر</button>}</div>}</div></div>;
}
