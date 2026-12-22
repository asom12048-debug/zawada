"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const optional = z.string().trim().max(160).transform(value => value || null);
const schema = z.object({ name: z.string().trim().min(2).max(120), phone: optional, contactPerson: optional, address: optional });

export async function createSupplier(_status: string, form: FormData) {
  await requireRole(["ADMIN"]);
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "اكتب اسم المورد (حرفين على الأقل).";
  if (await prisma.supplier.findFirst({ where: { name: parsed.data.name }, select: { id: true } })) return "في مورد مسجّل بنفس الاسم.";
  await prisma.supplier.create({ data: parsed.data });
  revalidatePath("/admin/suppliers");
  return "تم حفظ المورد.";
}
