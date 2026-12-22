"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const optionalText = (max: number) => z.string().trim().max(max).optional();
const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactPerson: optionalText(120),
  phone: optionalText(40),
  address: optionalText(250),
});

export async function createSupplier(_state: string, form: FormData): Promise<string> {
  await requireRole(["ADMIN"]);

  const value = (key: string) => String(form.get(key) ?? "").trim();
  const parsed = supplierSchema.safeParse({
    name: value("name"),
    contactPerson: value("contactPerson") || undefined,
    phone: value("phone") || undefined,
    address: value("address") || undefined,
  });
  if (!parsed.success) return "أدخل اسم المورد بشكل صحيح، وتحقق من طول الحقول.";

  const existing = await prisma.supplier.findFirst({
    where: { name: { equals: parsed.data.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) return "يوجد مورد بهذا الاسم بالفعل.";

  try {
    await prisma.supplier.create({ data: parsed.data });
  } catch {
    return "تعذر حفظ المورد. تحقق من البيانات وحاول مرة أخرى.";
  }

  for (const path of ["/admin/suppliers", "/admin/products/new", "/admin/warehouse/receipts/new", "/admin/procurement"]) {
    revalidatePath(path);
  }
  return "تمت إضافة المورد بنجاح، وأصبح متاحًا عند إضافة الأصناف واستلام البضاعة.";
}
