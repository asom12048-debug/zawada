"use client";
import { useActionState } from "react";
import { createCatalogDraft } from "@/app/(admin)/admin/products/new/actions";
export function NewCatalogProductForm({ suppliers }: { suppliers: { id: string; name: string }[] }) {
  const [status, action, pending] = useActionState(createCatalogDraft, "");
  const fields = [["sku","رمز الصنف"],["name","اسم الصنف"],["category","القسم"],["productType","النوع"],["brand","الماركة"],["unitSize","محتويات العلبة، مثل 12 × 250 مل"]] as const;
  return <form action={action} className="catalog-editor">{fields.map(([field, label]) => <label key={field}>{label}<input name={field} required maxLength={field === "name" ? 160 : 100} /></label>)}<label>المورد<select required name="supplierId" defaultValue=""><option value="" disabled>اختَر موردًا</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>سعر العلبة بالشيكل<input required name="wholesalePrice" type="number" min="0.01" step="0.01" /></label><button type="submit" className="btn btn-primary" disabled={pending || !suppliers.length}>حفظ كمسوّدة</button>{!suppliers.length && <p><a href="/admin/suppliers">سجّل موردًا أولًا ←</a></p>}<p role="status">{status}</p></form>;
}
