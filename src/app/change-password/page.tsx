"use client";
import { useState, type FormEvent } from "react";
import { useSession, signOut } from "next-auth/react";

export default function ChangePasswordPage() {
  const { data: session } = useSession();
  const minimum = session?.user?.role === "RETAILER" ? 10 : 16;
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNext] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/account/change-password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currentPassword, newPassword }) });
      if (!response.ok) { setMessage(`تعذر تغيير كلمة المرور. تأكد من الكلمة الحالية واستخدم كلمة جديدة من ${minimum} أحرف على الأقل.`); return; }
      setCurrent(""); setNext("");
      await signOut({ callbackUrl: "/login" });
    } catch { setMessage("تعذر الاتصال بالخادم. حاول مرة أخرى."); }
    finally { setBusy(false); }
  }
  return <main dir="rtl" className="mx-auto max-w-md space-y-6 p-8"><h1 className="text-2xl font-bold">تغيير كلمة المرور</h1><p>يجب تغيير كلمة المرور المؤقتة قبل استخدام النظام.</p><form onSubmit={submit} className="space-y-4"><label className="block">كلمة المرور الحالية<input type="password" autoComplete="current-password" required value={currentPassword} onChange={e => setCurrent(e.target.value)} className="block w-full rounded border p-2" /></label><label className="block">كلمة المرور الجديدة (على الأقل {minimum} أحرف)<input type="password" autoComplete="new-password" minLength={minimum} maxLength={128} required value={newPassword} onChange={e => setNext(e.target.value)} className="block w-full rounded border p-2" /></label><button type="submit" disabled={busy} className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50">{busy ? "جارٍ الحفظ" : "تغيير كلمة المرور"}</button><p role="alert">{message}</p></form></main>;
}
