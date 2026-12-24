"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { RECOVERY_SEARCH_MIN, searchRecoveryAccounts, type RecoveryAccount } from "@/lib/password-recovery-search";

const roleLabels: Record<string, string> = { ADMIN: "مسؤول", ACCOUNTANT: "محاسب", DRIVER: "سائق", RETAILER: "صاحب محل" };

type ResetResponse = { ok: boolean; data?: { temporaryPassword?: string; passwordChangeRequired?: boolean } };

export default function AdminPasswordRecoveryPage() {
  const [userId, setUserId] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RecoveryAccount[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [credential, setCredential] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") setCredential(""); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hide);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", hide); };
  }, []);

  function choose(id: string) { setUserId(id); setConfirmation(false); setCredential(""); setMessage(""); }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searching || busy || query.trim().length < RECOVERY_SEARCH_MIN) return;
    setSearching(true);
    setSearchError("");
    setResults(null);
    choose("");
    try { setResults(await searchRecoveryAccounts(query)); }
    catch { setSearchError("تعذر البحث. تحقق من الاتصال والصلاحيات ثم حاول مجددًا."); }
    finally { setSearching(false); }
  }

  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !confirmation || !userId.trim()) return;
    inFlight.current = true;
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
        const errors: Record<number, string> = {
          401: "انتهت جلسة الدخول. سجّل الدخول من جديد.",
          403: "لا تملك صلاحية إعادة تعيين هذا الحساب.",
          404: "لم يُعثر على الحساب.",
          409: "تغيّرت بيانات الحساب أثناء العملية. تحقق من حالته قبل إعادة المحاولة.",
          429: "تم بلوغ الحد المسموح لإعادة التعيين. انتظر قبل المحاولة مجددًا.",
        };
        setMessage(errors[response.status] ?? "تعذرت إعادة التعيين. تحقق من حالة الحساب قبل تكرار الطلب.");
        return;
      }
      setCredential(result.data.temporaryPassword);
      setMessage("تمت إعادة التعيين. سلّم كلمة المرور المؤقتة عبر قناة آمنة. سيُطلب من المستخدم تغييرها.");
      setConfirmation(false);
    } catch {
      setMessage("تعذر التأكد من نتيجة العملية. تحقق من حالة الحساب قبل إعادة المحاولة.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <main dir="rtl" className="mx-auto max-w-2xl space-y-5 p-6">
    <h1 className="text-2xl font-bold">إعادة تعيين كلمات المرور</h1>
    <p>هذه العملية مخصصة للمسؤول فقط. ابحث عن الحساب واختره، وتحقق من هوية صاحبه خارج النظام قبل المتابعة. إعادة التعيين تبطل كلمة المرور السابقة.</p>
    <form onSubmit={search} role="search" className="space-y-3 rounded-lg border p-5" aria-busy={searching}>
      <label className="block">الاسم أو البريد الإلكتروني أو اسم المحل
        <input type="search" required minLength={RECOVERY_SEARCH_MIN} maxLength={80} autoComplete="off" disabled={busy} value={query} onChange={e => setQuery(e.target.value)} className="mt-1 block w-full rounded border p-2" />
      </label>
      <button type="submit" disabled={busy || searching || query.trim().length < RECOVERY_SEARCH_MIN} className="rounded border px-5 py-2 disabled:opacity-50">{searching ? "جارٍ البحث..." : "بحث"}</button>
      {searchError && <p role="alert">{searchError}</p>}
      {results?.length === 0 && <p role="status">لا يوجد حساب مطابق.</p>}
      {results && results.length > 0 && <fieldset disabled={busy} className="space-y-2"><legend>اختر الحساب (تظهر أول 10 نتائج)</legend>{results.map(account => <label key={account.id} className="flex items-center gap-2 rounded border p-3"><input type="radio" name="account" value={account.id} checked={userId === account.id} onChange={() => choose(account.id)} /><span><strong>{account.name}</strong> · {roleLabels[account.role] ?? account.role} · <bdi>{account.id.slice(-6)}</bdi></span></label>)}</fieldset>}
    </form>
    <form onSubmit={reset} className="space-y-4 rounded-lg border p-5" aria-busy={busy}>
      <label className="flex items-start gap-2"><input type="checkbox" disabled={busy} checked={confirmation} onChange={e => setConfirmation(e.target.checked)} className="mt-1" /><span>تحققت من هوية صاحب الحساب وأؤكد إعادة تعيين كلمة مروره.</span></label>
      <button type="submit" disabled={busy || !confirmation || !userId.trim()} className="rounded bg-blue-700 px-5 py-2 text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{busy ? "جارٍ التنفيذ..." : "إصدار كلمة مرور مؤقتة"}</button>
    </form>
    <p role="status" aria-live="polite">{message}</p>
    {credential && <section className="space-y-3 rounded-lg border p-4" aria-label="كلمة المرور المؤقتة">
      <p className="font-semibold">كلمة المرور المؤقتة (لن تُعرض مجددًا بعد إخفائها)</p>
      <output dir="ltr" className="block break-all rounded bg-gray-100 p-3 font-mono text-black">{credential}</output>
      <button type="button" onClick={() => { setCredential(""); setMessage("أُخفيت كلمة المرور المؤقتة."); }} className="rounded border px-4 py-2">إخفاء كلمة المرور</button>
    </section>}
  </main>;
}
