"use client";
import { useRef, useState, type FormEvent } from "react";
import { signOut } from "next-auth/react";

export default function ChangePasswordPage() {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNext] = useState("");
  const [confirmPassword, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    if (newPassword !== confirmPassword) { setMessage("كلمتا المرور الجديدتان غير متطابقتين."); return; }
    inFlight.current = true; setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/account/change-password", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify({ currentPassword, newPassword, confirmPassword }) });
      if (!response.ok) { setMessage("تعذر تغيير كلمة المرور. تحقق من الكلمة الحالية، واستخدم 16 حرفاً على الأقل تتضمن أحرفاً كبيرة وصغيرة وأرقاماً ورمزاً، ثم تأكد من التطابق."); return; }
      setCurrent(""); setNext(""); setConfirm("");
      await signOut({ callbackUrl: "/login" });
    } catch { setMessage("تعذر الاتصال بالخادم. تحقق من حالة الحساب قبل إعادة المحاولة."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <main dir="rtl" className="mx-auto max-w-md space-y-6 p-8">
    <h1 className="text-2xl font-bold">تغيير كلمة المرور</h1>
    <p>يجب تغيير كلمة المرور المؤقتة قبل استخدام النظام. بعد النجاح، سجّل الدخول مجددًا.</p>
    <form onSubmit={submit} aria-busy={busy} className="space-y-4">
      <label className="block">كلمة المرور الحالية<input type="password" autoComplete="current-password" required disabled={busy} value={currentPassword} onChange={e => setCurrent(e.target.value)} className="block w-full rounded border p-2" /></label>
      <label className="block">كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={16} maxLength={128} required disabled={busy} value={newPassword} onChange={e => setNext(e.target.value)} className="block w-full rounded border p-2" /></label>
      <label className="block">تأكيد كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={16} maxLength={128} required disabled={busy} value={confirmPassword} onChange={e => setConfirm(e.target.value)} className="block w-full rounded border p-2" /></label>
      <button type="submit" disabled={busy} className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50">{busy ? "جارٍ الحفظ" : "تغيير كلمة المرور"}</button>
      <p role="alert" aria-live="assertive">{message}</p>
    </form>
  </main>;
}
