"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AssignShiftButton({ driverId, driverName, orderIds }: { driverId: string; driverName: string; orderIds: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function assign() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/driver/assign-shift", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ driverId, orderIds: orderIds.slice(0, 100) }) });
      if (response.ok) router.refresh();
      else setError("تعذّر تسليم الطلبات للسائق. حدّث الصفحة وحاول مجددًا.");
    } catch { setError("تعذّر الاتصال بالخدمة."); }
    finally { setBusy(false); }
  }
  return <><button type="button" className="btn btn-primary" disabled={busy} onClick={assign}>{busy ? "جارٍ التسليم…" : `سلّم الطلبات إلى ${driverName}`}</button>{error && <p role="alert">{error}</p>}</>;
}
