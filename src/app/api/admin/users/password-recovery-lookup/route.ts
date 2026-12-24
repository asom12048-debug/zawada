import { z } from "zod";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const querySchema = z.string().trim().min(3).max(80);
/** Minimal ADMIN-only account search; never expose credential material. */
export async function GET(request: Request) {
  try {
    const session = await requireRole(["ADMIN"]);
    const actor = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
    if (actor?.role !== "ADMIN") throw new HttpError(403, "FORBIDDEN");
    const query = querySchema.parse(new URL(request.url).searchParams.get("q"));
    const users = await prisma.user.findMany({
      where: { id: { not: session.user.id }, OR: [
        { name: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
        { id: { equals: query } },
        { retailerStore: { is: { shopName: { contains: query, mode: "insensitive" } } } },
      ] },
      select: { id: true, name: true, role: true },
      take: 10,
      orderBy: { name: "asc" },
    });
    return apiSuccess({ users }, { request });
  } catch (error) { return apiError(error, request); }
}
