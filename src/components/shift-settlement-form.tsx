"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

export function ShiftSettlementForm({ shiftId }: { shiftId: string }) {
 const router = useRouter();
 const attempt = useRef<{ amount: string; key: string } | null>(null);
 const [busy, setBusy] = useState(false), [done, setDone] = useState(false), [status, setStatus] = useState("");
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (busy || done) return;
  const data = new FormData(event.currentTarget);
  const amount = String(data.get("amount") ?? "").trim();
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount) || data.get("received") !== "on") { setStatus("أدخل المبلغ الفعلي وأكّد الاستلام."); return; }
  const key = attempt.current?.amount === amount ? attempt.current.key : crypto.randomUUID();
  attempt.current = { amount, key };
  setBusy(true); setStatus("");
  try {
   const response = await fetch("/api/accountant/zero-out-shift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shiftId, cashHandedToAccountant: amount, idempotencyKey: key }) });
   const result = await response.json();
   if (!response.ok || !result.ok) {
    setStatus(result.error?.code === "ZERO_OUT_VARIANCE" ? "المبلغ المدخل لا يطابق النقد المتوقع. راجع المبلغ والإيداعات قبل التسوية." : result.error?.code === "SHIFT_HAS_LOADED_ORDERS" ? "لا يمكن تسوية الوردية: يوجد طلب محمّل لم يُؤكّد تسليمه بعد. أكمل إثبات التسليم أولًا." : result.error?.code === "SHIFT_SETTLEMENT_CONFLICT_RETRY" ? "تزامنت التسوية مع حركة أخرى. حدّث الصفحة ثم أعد المحاولة." : "تعذّرت التسوية. راجع حالة الوردية وصلاحية الحساب.");
    return;
   }
   setDone(true); setStatus("تم تسجيل الاستلام وتسوية الوردية."); router.refresh();
  } catch { setStatus("تعذّر تأكيد النتيجة. يمكنك إعادة المحاولة بنفس المبلغ من دون تكرار القيد."); }
  finally { setBusy(false); }
 }
 return <form className="shop-ops-fields" onSubmit={submit}><label>النقد اللي استلمته فعليًا (شيكل)<input name="amount" type="number" min="0" max="999999999999.99" step="0.01" dir="ltr" required disabled={busy || done} /></label><label><span><input type="checkbox" name="received" required disabled={busy || done} /> أؤكّد استلام المبلغ من السائق.</span></label><div><button className="btn btn-primary" type="submit" disabled={busy || done}>تسجيل الاستلام وتسوية الوردية</button></div><p role="status">{status}</p></form>;
}
