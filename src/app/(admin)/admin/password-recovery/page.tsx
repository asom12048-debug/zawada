"use client";

import { useEffect, useState, type FormEvent } from "react";

type ResetResponse = { ok: boolean; data?: { temporaryPassword?: string; passwordChangeRequired?: boolean } };

export default function AdminPasswordRecoveryPage() {
  const [userId, setUserId] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [credential, setCredential] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") setCredential(""); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !confirmation || !userId.trim()) return;
    setBusy(true);
    setCredential("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ userId: userId.trim() }),
      });
      const result = await response.json() as ResetResponse;
      if (!response.ok || !result.ok || !result.data?.temporaryPassword) {
        setMessage(response.status === 403 ? "لا تملك صلاحية إعادة تعيين هذا الحساب." : response.status === 404 ? "لم يُعثر على الحساب." : "تعذرت إعادة التعيين. لا تكرر الطلب قبل التحقق من حالة الحساب.");
        return;
      }
      setCredential(result.data.temporaryPassword);
      setMessage("تمت إعادة التعيين. اعرض كلمة المرور المؤقتة مرة واحدة وسلّمها عبر قناة آمنة. سيُطلب من المستخدم تغييرها.");
      setConfirmation(false);
    } catch {
      setMessage("تعذر التأكد من نتيجة العملية. تحقق من حالة الحساب قبل إعادة المحاولة.");
    } finally {
      setBusy(false);
    }
  }

  return <main dir="rtl" className="mx-auto max-w-2xl space-y-5 p-6">
    <h1 className="text-2xl font-bold">إعادة تعيين كلمات المرور</h1>
    <p>هذه العملية مخصصة للمسؤول فقط. استخدم معرّف المستخدم الصحيح، وتحقق من هويته خارج النظام قبل المتابعة. إعادة التعيين تبطل كلمة المرور السابقة.</p>
    <form onSubmit={reset} className="space-y-4 rounded-lg border p-5">
      <label className="block">معرّف المستخدم
        <input required maxLength={128} autoComplete="off" value={userId} onChange={e => { setUserId(e.target.value); setConfirmation(false); setCredential(""); }} className="mt-1 block w-full rounded border p-2" />
      </label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={confirmation} onChange={e => setConfirmation(e.target.checked)} className="mt-1" /><span>تحققت من هوية صاحب الحساب وأؤكد إعادة تعيين كلمة مروره.</span></label>
      <button type="submit" disabled={busy || !confirmation || !userId.trim()} className="rounded bg-blue-700 px-5 py-2 text-white disabled:opacity-50">{busy ? "جارٍ التنفيذ..." : "إصدار كلمة مرور مؤقتة"}</button>
    </form>
    <p role="status" aria-live="polite">{message}</p>
    {credential && <section className="space-y-3 rounded-lg border p-4" aria-label="كلمة المرور المؤقتة">
      <p className="font-semibold">كلمة المرور المؤقتة (لن تُعرض مجددًا بعد إخفائها)</p>
      <output dir="ltr" className="block break-all rounded bg-gray-100 p-3 font-mono text-black">{credential}</output>
      <button type="button" onClick={() => { setCredential(""); setMessage("أُخفيت كلمة المرور المؤقتة."); }} className="rounded border px-4 py-2">إخفاء كلمة المرور</button>
    </section>}
  </main>;
}
