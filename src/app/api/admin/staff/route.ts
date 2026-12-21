import { hash } from "bcryptjs";
import { z } from "zod";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const staffInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(2).max(100),
  role: z.enum(["ACCOUNTANT", "DRIVER"]),
  temporaryPassword: z.string().min(16).max(128),
}).strict();

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN"]);
    const staff = await prisma.user.findMany({ where: { role: { in: ["ACCOUNTANT", "DRIVER"] } }, select: { id: true, email: true, name: true, role: true, passwordChangeRequired: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 });
    return apiSuccess(staff, { request });
  } catch (error) { return apiError(error, request); }
}

export async function POST(request: Request) {
  try {
    await requireRole(["ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const input = staffInput.parse(await request.json());
    const passwordHash = await hash(input.temporaryPassword, 12);
    const user = await prisma.user.create({ data: { email: input.email, name: input.name, role: input.role, passwordHash, passwordChangeRequired: true }, select: { id: true, email: true, name: true, role: true, passwordChangeRequired: true } });
    return apiSuccess(user, { request, status: 201 });
  } catch (error) { return apiError(error, request); }
}
