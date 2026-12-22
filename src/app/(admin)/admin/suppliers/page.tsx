import Link from "next/link";
import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { NewSupplierForm } from "@/components/new-supplier-form";
import "../products/catalog-editor.css";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  await requireRole(["ADMIN"]);
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, phone: true } });
  return <section className="card">
    <Link href="/admin/products/new">إضافة صنف</Link>
    <h1>الموردين</h1>
    <p>سجّل المورد أولًا، وبعدها أضف أصنافه واستلم بضاعته.</p>
    <NewSupplierForm />
    <h2>الموردين المسجّلين</h2>
    {suppliers.length ? <ul>{suppliers.map(s => <li key={s.id}>{s.name}{s.phone && <> · <bdi>{s.phone}</bdi></>}</li>)}</ul> : <p>لا يوجد موردين بعد.</p>}
  </section>;
}
