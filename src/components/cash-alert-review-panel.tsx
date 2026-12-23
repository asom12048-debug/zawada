"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Alert = { id: string; amount: string; threshold: string; createdAt: string };

export function CashAlertReviewPanel({ alerts }: { alerts: Alert[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  if (!alerts.length) return null;

  async function review(alertId: string) {
    if (busyId) return;
    setBusyId(alertId);
    setMessage("");
    try {
      const response = await fetch("/api/accountant/review-cash-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertId }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setMessage("تعذّرت مراجعة التنبيه. حدّث الصفحة وحاول مرة أخرى.");
        return;
      }
      setMessage("تم تسجيل مراجعة التنبيه.");
      router.refresh();
    } catch {
      setMessage("تعذّر تأكيد النتيجة. حدّث الصفحة للتحقق من حالة التنبيه.");
    } finally {
      setBusyId("");
    }
  }

  return <section className="card">
    <h2>تنبيهات النقد بانتظار المراجعة</h2>
    <p>انخفاض رصيد السائق لا يغلق التنبيه تلقائيًا. راجع الحركة ثم أكّد المراجعة.</p>
    <ul className="shop-ops-list">
      {alerts.map(alert => <li key={alert.id}>
        <div><strong>تنبيه حيازة نقدية</strong><p>الرصيد عند التنبيه: {alert.amount} شيكل · الحد: {alert.threshold} شيكل</p><small>{new Date(alert.createdAt).toLocaleString("ar-PS")}</small></div>
        <button className="btn btn-primary" type="button" disabled={Boolean(busyId)} onClick={() => review(alert.id)}>{busyId === alert.id ? "جارٍ التسجيل…" : "تأكيد مراجعة التنبيه"}</button>
      </li>)}
    </ul>
    <p role="status">{message}</p>
  </section>;
}
