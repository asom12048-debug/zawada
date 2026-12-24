"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Accountant = { id: string; name: string; email: string; disabledAt: string | null };
type Store = { id: string; shopName: string; city: string; zone: string; isActive: boolean };
type Assignment = { accountantId: string; retailerStoreId: string };
type Payload = { accountants: Accountant[]; stores: Store[]; assignments: Assignment[] };
type ApiResult<T> = { ok: boolean; data?: T; error?: { code?: string } };

export function AdminAccountantStoreAccess() {
  const [data, setData] = useState<Payload>({ accountants: [], stores: [], assignments: [] });
  const [accountantId, setAccountantId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/accountant-store-access", { cache: "no-store" });
      const body = await response.json() as ApiResult<Payload>;
      if (!response.ok || !body.ok || !body.data) throw new Error("LOAD_FAILED");
      setData(body.data);
      setAccountantId(current => {
        const keep = body.data!.accountants.some(person => person.id === current);
        return keep ? current : body.data!.accountants[0]?.id ?? "";
      });
    } catch {
      setMessage("تعذّر تحميل صلاحيات المحاسبين. حدّث الصفحة وحاول مجددًا.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const activeAccountant = useMemo(
    () => data.accountants.find(person => person.id === accountantId) ?? null,
    [data.accountants, accountantId],
  );

  useEffect(() => {
    setSelected(data.assignments.filter(item => item.accountantId === accountantId).map(item => item.retailerStoreId));
  }, [data.assignments, accountantId]);

  function toggle(storeId: string, checked: boolean) {
    setSelected(current => checked
      ? [...new Set([...current, storeId])]
      : current.filter(id => id !== storeId));
  }

  async function save() {
    if (!accountantId || activeAccountant?.disabledAt || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/accountant-store-access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountantId, retailerStoreIds: selected }),
      });
      const body = await response.json() as ApiResult<{ accountantId: string; retailerStoreIds: string[] }>;
      if (!response.ok || !body.ok || !body.data) {
        const code = body.error?.code;
        setMessage(code === "ACTIVE_ACCOUNTANT_NOT_FOUND"
          ? "هذا الحساب غير موجود أو معطّل."
          : code === "UNKNOWN_STORE_ASSIGNMENT"
            ? "تغيّر سجل المحلات. حدّث الصفحة قبل الحفظ."
            : "تعذّر حفظ الصلاحيات. راجع اتصالك وحاول مجددًا.");
        return;
      }
      setData(current => ({
        ...current,
        assignments: [
          ...current.assignments.filter(item => item.accountantId !== accountantId),
          ...body.data!.retailerStoreIds.map(retailerStoreId => ({ accountantId, retailerStoreId })),
        ],
      }));
      setMessage("تم حفظ صلاحيات المحاسب. سيظهر له فقط ما خُصّص له من متاجر.");
    } catch {
      setMessage("تعذّر الاتصال بالخادم.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main dir="rtl" className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">صلاحيات المحاسبين على المتاجر</h1>
        <p>اختر المحاسب ثم حدّد المتاجر المسموح له بالاطلاع على بياناتها المالية وطلباتها. المحاسب بلا متاجر مخصّصة لا يرى بيانات أي متجر.</p>
      </header>
      {loading ? <p role="status">جارٍ تحميل الصلاحيات...</p> : data.accountants.length === 0
        ? <section className="rounded-lg border p-5">لا توجد حسابات محاسبين. أنشئ حسابًا من إدارة الموظفين أولًا.</section>
        : <>
          <section className="rounded-lg border p-5 space-y-3">
            <label className="block font-medium" htmlFor="accountant-select">المحاسب</label>
            <select id="accountant-select" className="block w-full rounded border p-3" value={accountantId} onChange={event => setAccountantId(event.target.value)}>
              {data.accountants.map(person => <option key={person.id} value={person.id}>{person.name} — {person.email}{person.disabledAt ? " (معطّل)" : ""}</option>)}
            </select>
            {activeAccountant?.disabledAt && <p role="alert">الحساب معطّل. أعد تفعيله قبل تعديل صلاحياته.</p>}
            <p className="text-sm">المتاجر المحددة: {selected.length} من {data.stores.length}</p>
          </section>
          <section className="rounded-lg border p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">المتاجر</h2>
              <button type="button" className="rounded border px-3 py-2" disabled={busy || !data.stores.length} onClick={() => setSelected(data.stores.filter(store => store.isActive).map(store => store.id))}>تحديد المتاجر النشطة</button>
            </div>
            {data.stores.length === 0 ? <p>لا توجد متاجر مسجلة.</p> : <ul className="grid gap-2 sm:grid-cols-2">
              {data.stores.map(store => (
                <li key={store.id} className="rounded border p-3">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" className="mt-1 h-4 w-4" checked={selected.includes(store.id)} disabled={busy || Boolean(activeAccountant?.disabledAt)} onChange={event => toggle(store.id, event.target.checked)} />
                    <span>
                      <strong>{store.shopName}</strong>
                      <span className="block text-sm">{store.city} · {store.zone}</span>
                      {!store.isActive && <span className="block text-sm">متجر غير نشط</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>}
          </section>
          <button type="button" onClick={() => void save()} disabled={busy || loading || !accountantId || Boolean(activeAccountant?.disabledAt)} className="rounded bg-blue-700 px-5 py-3 text-white disabled:opacity-50">
            {busy ? "جارٍ حفظ الصلاحيات..." : "حفظ صلاحيات المحاسب"}
          </button>
        </>}
      <p role="status" aria-live="polite">{message}</p>
    </main>
  );
}
