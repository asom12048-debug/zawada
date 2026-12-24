"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type Staff = { id: string; name: string; email: string; role: "ACCOUNTANT" | "DRIVER"; passwordChangeRequired: boolean; disabledAt: string | null };
type ApiResult<T> = { ok: boolean; data?: T };

export default function StaffPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ACCOUNTANT" | "DRIVER">("ACCOUNTANT");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/staff", { cache: "no-store" });
      if (!response.ok) throw new Error("load failed");
      const body = await response.json() as ApiResult<Staff[]>;
      if (!body.ok || !Array.isArray(body.data)) throw new Error("invalid response");
      setStaff(body.data);
    } catch { setMessage("تعذر تحميل الموظفين. حاول تحديث الصفحة."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function setDisabled(person: Staff, disabled: boolean) {
    if (busy || (disabled && !window.confirm(`تعطيل حساب ${person.name}؟ لن يستطيع تسجيل الدخول.`))) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/staff", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: person.id, disabled }) });
      if (!response.ok) { setMessage(response.status === 409 ? "لا يمكن تعطيل سائق لديه وردية مفتوحة أو حمولة لم تُغلق." : "تعذر تغيير حالة الحساب."); return; }
      setMessage(disabled ? "تم تعطيل الحساب." : "تمت إعادة تفعيل الحساب.");
      await load();
    } catch { setMessage("تعذر الاتصال بالخادم."); }
    finally { setBusy(false); }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || password.length < 16) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, email, role, temporaryPassword: password }) });
      if (!response.ok) { setMessage(response.status === 409 ? "البريد مستخدم بالفعل." : "تعذر إنشاء الموظف. تحقق من البيانات والصلاحيات."); return; }
      setName(""); setEmail(""); setPassword("");
      setMessage("تم إنشاء الموظف. سلّم كلمة المرور المؤقتة عبر قناة آمنة، وسيُطلب تغييرها عند أول دخول.");
      await load();
    } catch { setMessage("تعذر الاتصال بالخادم."); }
    finally { setPassword(""); setBusy(false); }
  }
  return <main dir="rtl" className="mx-auto max-w-4xl space-y-6 p-6">
    <h1 className="text-2xl font-bold">إدارة الموظفين</h1>
    <p>إنشاء حسابات المحاسبين والسائقين. كلمة المرور المؤقتة لا تُعرض في قائمة الموظفين.</p>
    <form onSubmit={create} className="grid gap-4 rounded-lg border p-5 sm:grid-cols-2">
      <label className="block">الاسم<input required minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
      <label className="block">البريد الإلكتروني<input type="email" required maxLength={254} autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
      <label className="block">الدور<select value={role} onChange={e => setRole(e.target.value as "ACCOUNTANT" | "DRIVER")} className="mt-1 block w-full rounded border p-2"><option value="ACCOUNTANT">محاسب</option><option value="DRIVER">سائق</option></select></label>
      <label className="block">كلمة مرور مؤقتة (16 حرفاً على الأقل)<input type="password" autoComplete="new-password" required minLength={16} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} className="mt-1 block w-full rounded border p-2" /></label>
      <button type="submit" disabled={busy} className="rounded bg-blue-700 px-5 py-2 text-white disabled:opacity-50 sm:col-span-2">{busy ? "جارٍ الإنشاء" : "إنشاء حساب الموظف"}</button>
    </form>
    <p role="status" aria-live="polite">{message}</p>
    <section><h2 className="mb-3 text-xl font-semibold">الحسابات الحالية</h2>{loading ? <p>جارٍ التحميل...</p> : staff.length === 0 ? <p>لا توجد حسابات موظفين لعرضها.</p> : <ul className="space-y-2">{staff.map(person => <li key={person.id} className="rounded border p-3"><strong>{person.name}</strong><p className="break-all">{person.email}</p><p>{person.role === "ACCOUNTANT" ? "محاسب" : "سائق"} | {person.passwordChangeRequired ? "بانتظار تغيير كلمة المرور" : "تم تغيير كلمة المرور"}{person.disabledAt ? " | معطّل" : ""}</p><button type="button" disabled={busy} onClick={() => void setDisabled(person, !person.disabledAt)} className="mt-2 rounded border px-4 py-2 disabled:opacity-50">{person.disabledAt ? "إعادة تفعيل" : "تعطيل الحساب"}</button></li>)}</ul>}</section>
  </main>;
}
