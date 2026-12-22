"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
type User = { id: string; name: string; role: string };
type ResetResponse = { ok: boolean; data?: { temporaryPassword?: string } };
type LookupResponse = { ok: boolean; data?: { users?: User[] } };
export default function AdminPasswordRecoveryPage() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [selected, setSelected] = useState<User | null>(null);
  const [searching, setSearching] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [credential, setCredential] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") setCredential(""); };
    const leave = () => setCredential("");
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", leave); };
  }, []);
  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.trim().length < 3 || searching || busy) return;
    setSearching(true); setSelected(null); setConfirmation(false); setCredential(""); setUsers([]); setMessage("");
    try {
      const response = await fetch(`/api/admin/users/password-recovery-lookup?q=${encodeURIComponent(query.trim())}`, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as LookupResponse;
      if (!response.ok || !result.ok) { setMessage("تعذر البحث عن الحسابات. تحقق من الصلاحيات وحاول لاحقًا."); return; }
      setUsers(result.data?.users ?? []);
      if (!result.data?.users?.length) setMessage("لم يُعثر على حساب مطابق.");
    } catch { setMessage("تعذر الاتصال بخدمة البحث."); }
    finally { setSearching(false); }
  }
  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !confirmation || !selected) return;
    inFlight.current = true; setBusy(true); setCredential(""); setMessage("");
    try {
      const response = await fetch("/api/admin/users/reset-password", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify({ userId: selected.id }) });
      const result = await response.json() as ResetResponse;
      if (!response.ok || !result.ok || !result.data?.temporaryPassword) {
        const errors: Record<number, string> = { 401: "انتهت جلسة الدخول.", 403: "لا تملك صلاحية إعادة التعيين.", 404: "الحساب غير موجود.", 409: "تغيرت بيانات الحساب. تحقق قبل إعادة المحاولة.", 429: "تم بلوغ الحد المسموح. انتظر قبل المحاولة مجددًا." };
        setMessage(errors[response.status] ?? "تعذرت إعادة التعيين. تحقق من حالة الحساب قبل تكرار الطلب."); return;
      }
      setCredential(result.data.temporaryPassword);
      setMessage("تمت إعادة التعيين. سلّم كلمة المرور المؤقتة عبر قناة آمنة، ثم أخفها.");
      setConfirmation(false);
    } catch { setMessage("تعذر التأكد من نتيجة العملية. تحقق من حالة الحساب قبل إعادة المحاولة."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <main dir="rtl" className="mx-auto max-w-2xl space-y-5 p-6">
    <h1 className="text-2xl font-bold">إعادة تعيين كلمات المرور</h1>
    <p>هذه العملية للمسؤول فقط. تحقق من هوية صاحب الحساب خارج النظام قبل إصدار كلمة مرور مؤقتة.</p>
    <form onSubmit={search} className="space-y-3 rounded-lg border p-4">
      <label className="block">ابحث باسم المستخدم أو بريده أو معرّفه
        <input required minLength={3} maxLength={80} autoComplete="off" value={query} disabled={busy || searching} onChange={e => { setQuery(e.target.value); setSelected(null); setConfirmation(false); setUsers([]); setCredential(""); }} className="mt-1 block w-full rounded border p-2" />
      </label>
      <button type="submit" disabled={busy || searching || query.trim().length < 3} className="rounded border px-4 py-2 disabled:opacity-50">{searching ? "جارٍ البحث..." : "البحث عن حساب"}</button>
      {users.length > 0 && <fieldset className="space-y-2"><legend className="font-semibold">اختر الحساب المستهدف</legend>{users.map(user => <label key={user.id} className="flex items-center gap-2 rounded border p-2"><input type="radio" name="target" checked={selected?.id === user.id} disabled={busy} onChange={() => { setSelected(user); setConfirmation(false); setCredential(""); }} /><span>{user.name} ({user.role})</span><span dir="ltr" className="text-xs">{user.id}</span></label>)}</fieldset>}
    </form>
    <form onSubmit={reset} aria-busy={busy} className="space-y-4 rounded-lg border p-5">
      <p>الحساب المختار: {selected ? `${selected.name} (${selected.role})` : "لم يتم اختيار حساب"}</p>
      <label className="flex items-start gap-2"><input type="checkbox" disabled={!selected || busy} checked={confirmation} onChange={e => setConfirmation(e.target.checked)} className="mt-1" /><span>تحققت من هوية صاحب الحساب وأؤكد إعادة تعيين كلمة مروره.</span></label>
      <button type="submit" disabled={busy || !confirmation || !selected} className="rounded bg-blue-700 px-5 py-2 text-white disabled:opacity-50">{busy ? "جارٍ التنفيذ..." : "إصدار كلمة مرور مؤقتة"}</button>
    </form>
    <p role="status" aria-live="polite">{message}</p>
    {credential && <section className="space-y-3 rounded-lg border p-4" aria-label="كلمة المرور المؤقتة"><p className="font-semibold">كلمة المرور المؤقتة (تُعرض مرة واحدة)</p><output dir="ltr" className="block break-all rounded bg-gray-100 p-3 font-mono text-black">{credential}</output><button type="button" onClick={() => { setCredential(""); setMessage("أُخفيت كلمة المرور المؤقتة."); }} className="rounded border px-4 py-2">إخفاء كلمة المرور</button></section>}
  </main>;
}
