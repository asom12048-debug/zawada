"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { driverDepositErrorMessage } from "@/lib/operation-error-messages";
import { idempotencyAttemptFor, type IdempotencyAttempt } from "@/lib/idempotency-attempt";
import { hasCentPrecision } from "@/lib/money-precision";

export function DriverDeposit({ shiftId, cashInHand }: { shiftId: string; cashInHand: number }) {
  const router = useRouter(); const [open, setOpen] = useState(false); const [amount, setAmount] = useState(""); const [receiptImageUrl, setReceiptImageUrl] = useState(""); const [loading, setLoading] = useState(false); const attempt = useRef<IdempotencyAttempt | null>(null); const attemptStorageKey = `zawada-atm-deposit-attempt:${shiftId}`;
  const numericAmount = Number(amount); const valid = Number.isFinite(numericAmount) && numericAmount > 0 && hasCentPrecision(numericAmount) && numericAmount <= cashInHand && /^https:\/\//i.test(receiptImageUrl.trim());
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || loading) return;
    const intent = { shiftId, amount: numericAmount, receiptImageUrl: receiptImageUrl.trim() };
    const signature = JSON.stringify(intent);
    let saved: IdempotencyAttempt | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(attemptStorageKey) ?? "null"); } catch {}
    const currentAttempt = idempotencyAttemptFor(attempt.current ?? saved, signature, () => crypto.randomUUID());
    attempt.current = currentAttempt;
    try { sessionStorage.setItem(attemptStorageKey, JSON.stringify(currentAttempt)); } catch {}
    setLoading(true);
    try {
      const response = await fetch("/api/driver/atm-deposit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...intent, idempotencyKey: currentAttempt.key }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(driverDepositErrorMessage(result));
        return;
      }
      attempt.current = null;
      try { sessionStorage.removeItem(attemptStorageKey); } catch {}
      toast.success("تم تسجيل الإيداع وتحديث النقد في اليد");
      setAmount("");
      setReceiptImageUrl("");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("تعذر تأكيد النتيجة. أعد المحاولة بنفس المبلغ ورابط الإيصال؛ سيُستخدم نفس رقم العملية لمنع تكرار القيد.");
    } finally {
      setLoading(false);
    }
  }
  if (!open) return <button type="button" className="btn btn-secondary driver-deposit-open" disabled={cashInHand <= 0} onClick={() => setOpen(true)}>تسجيل إيداع ATM</button>;
  return <form className="driver-deposit-form" onSubmit={submit}><div className="driver-deposit-heading"><div><p className="eyebrow">حركة مالية</p><h3>تسجيل إيداع ATM</h3></div><button type="button" className="icon-button" aria-label="إغلاق نموذج الإيداع" disabled={loading} onClick={() => setOpen(false)}>×</button></div><p>سجّل المبلغ المودع ورابط صورة الإيصال. سيُخصم المبلغ من النقد المتوقع في يدك بعد اعتماد العملية.</p><div className="driver-deposit-fields"><div><label htmlFor="deposit-amount">مبلغ الإيداع</label><input id="deposit-amount" type="number" min="0.01" max={cashInHand} step="0.01" value={amount} disabled={loading} onChange={(event) => setAmount(event.target.value)} placeholder="0.00"/><small>الحد الأقصى الحالي: {cashInHand.toLocaleString("ar-PS-u-nu-latn", { minimumFractionDigits: 2 })}</small></div><div><label htmlFor="deposit-receipt">رابط صورة الإيصال</label><input id="deposit-receipt" type="url" inputMode="url" value={receiptImageUrl} disabled={loading} onChange={(event) => setReceiptImageUrl(event.target.value)} placeholder="رابط HTTPS لصورة الإيصال"/><small>استخدم رابط HTTPS آمنًا لصورة إيصال الإيداع.</small></div></div>{numericAmount > cashInHand && <div className="inline-alert danger" role="alert">المبلغ يتجاوز النقد المتوقع في اليد.</div>}<div className="driver-deposit-actions"><button type="button" className="btn btn-ghost" disabled={loading} onClick={() => setOpen(false)}>إلغاء</button><button type="submit" className="btn btn-primary" disabled={!valid || loading}>{loading ? "جارٍ تسجيل الإيداع..." : "تأكيد تسجيل الإيداع"}</button></div></form>;
}
