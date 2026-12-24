import { getToken } from "next-auth/jwt";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { matchesCredentialVersion } from "@/lib/auth-credential-version";
import { sessionEpoch } from "@/lib/session-epoch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-request-id": requestId };
  const credentialSecret = process.env.AUTH_SECRET;
  const jwtSecret = process.env.AUTH_SECRET;
  if (!credentialSecret || !jwtSecret) return new NextResponse(null, { status: 503, headers });
  try {
    const token = await getToken({ req: request, secret: jwtSecret });
    if (!token || typeof token.id !== "string" || typeof token.credentialVersion !== "string") return new NextResponse(null, { status: 401, headers });
    const account = await prisma.user.findUnique({ where: { id: token.id }, select: { passwordHash: true, role: true, passwordChangeRequired: true, disabledAt: true } });
    if (!account || account.disabledAt || !matchesCredentialVersion(token.credentialVersion, account.passwordHash, credentialSecret, await sessionEpoch(prisma, token.id, account.role))) return new NextResponse(null, { status: 401, headers });
    return NextResponse.json({ role: account.role, passwordChangeRequired: account.passwordChangeRequired }, { headers });
  } catch { return new NextResponse(null, { status: 503, headers }); }
}
