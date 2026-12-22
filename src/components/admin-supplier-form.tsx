"use client";

import { useActionState } from "react";
import { createSupplier } from "@/app/(admin)/admin/suppliers/actions";

export function AdminSupplierForm() {
  const [status, action, pending] = useActionState(createSupplier, "");
  return (
    <form action={action} className="catalog-editor">
      <label>اسم المورد<input name="name" required minLength={2} maxLength={120} /></label>
      <label>اسم مسؤول التواصل<input name="contactPerson" maxLength={120} /></label>
      <label>رقم الهاتف<input name="phone" type="tel" maxLength={40} dir="ltr" /></label>
      <label>العنوان<input name="address" maxLength={250} /></label>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "جارٍ حفظ المورد..." : "حفظ المورد"}
      </button>
      <p role="status" aria-live="polite">{status}</p>
    </form>
  );
}
