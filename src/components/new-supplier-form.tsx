"use client";
import { useActionState } from "react";
import { createSupplier } from "@/app/(admin)/admin/suppliers/actions";

export function NewSupplierForm() {
  const [status, action, pending] = useActionState(createSupplier, "");
  return <form action={action} className="catalog-editor">
    <label>اسم المورد<input name="name" required minLength={2} maxLength={120} /></label>
    <label>الهاتف (اختياري)<input name="phone" type="tel" dir="ltr" maxLength={160} /></label>
    <label>الشخص المسؤول (اختياري)<input name="contactPerson" maxLength={160} /></label>
    <label>العنوان (اختياري)<input name="address" maxLength={160} /></label>
    <button type="submit" className="btn btn-primary" disabled={pending}>حفظ المورد</button>
    <p role="status">{status}</p>
  </form>;
}
