import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { normalizeRetailerPhone } from "@/lib/retailer-phone";
import { credentialVersion, matchesCredentialVersion } from "@/lib/auth-credential-version";
import { sessionEpoch } from "@/lib/session-epoch";

const DUMMY_PASSWORD_HASH = "$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
const email = z.string().email();
const credentialsSchema = z.object({ email: z.string().trim().min(1).max(254), password: z.string().min(6).max(1024) });

export async function authorizeCredentials(raw: unknown) {
      const parsed = credentialsSchema.safeParse(raw);
      if (!parsed.success) return null;
      const identifier = parsed.data.email.toLowerCase();
      const phone = normalizeRetailerPhone(identifier);
      const alias = /^shop-[a-f0-9-]{36}@retailer\.invalid$/.test(identifier);
      const select = { id: true, name: true, email: true, passwordHash: true, role: true, disabledAt: true } as const;
      let user;
      let eligible = true;
      if (phone) {
        const [account] = await prisma.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "RetailerPhoneAccount" WHERE "phone" = ${phone}`;
        user = account ? await prisma.user.findUnique({ where: { id: account.userId }, select }) : null;
        eligible = user?.role === "RETAILER";
      } else if (alias) {
        const [account] = await prisma.$queryRaw<{ id: string }[]>`SELECT u."id" FROM "User" u JOIN "RetailerStore" s ON s."ownerId" = u."id" JOIN "ShopFieldEnrollment" e ON e."storeId" = s."id" WHERE u."email" = ${identifier} AND u."role" = 'RETAILER' AND (e."activatedAt" IS NOT NULL OR (u."passwordChangeRequired" = TRUE AND e."activatedAt" IS NULL AND e."activationDigest" IS NOT NULL AND e."activationExpires" > NOW()))`;
        user = account ? await prisma.user.findUnique({ where: { id: account.id }, select }) : null;
        eligible = user?.role === "RETAILER";
      } else {
        eligible = email.safeParse(identifier).success && !identifier.endsWith("@retailer.invalid");
        user = eligible ? await prisma.user.findUnique({ where: { email: identifier }, select }) : null;
      }
      const passwordMatches = await compare(parsed.data.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
      if (!user || !eligible || !passwordMatches || user.disabledAt) return null;
      return { id: user.id, name: user.name, email: phone || alias ? undefined : user.email, role: user.role, credentialVersion: credentialVersion(user.passwordHash, undefined, await sessionEpoch(prisma, user.id, user.role)) };
}

export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, user }) {
      // NextAuth v4 requires a JWT return value. Remove authorization claims
      // instead of returning null when the account or credentials are revoked.
      const invalidate = () => {
        delete token.id;
        delete token.role;
        delete token.credentialVersion;
        return token;
      };
      if (user) {
        if (typeof user.credentialVersion !== "string") return invalidate();
        token.id = user.id;
        token.role = user.role;
        token.credentialVersion = user.credentialVersion;
      }
      if (typeof token.id !== "string" || typeof token.credentialVersion !== "string") return invalidate();
      const account = await prisma.user.findUnique({ where: { id: token.id }, select: { passwordHash: true, role: true, disabledAt: true } });
      if (!account || account.disabledAt || !matchesCredentialVersion(token.credentialVersion, account.passwordHash, undefined, await sessionEpoch(prisma, token.id, account.role))) return invalidate();
      token.role = account.role;
      return token;
    },
    async session({ session, token }) {
      if (typeof token.id !== "string" || !token.role || typeof token.credentialVersion !== "string") {
        // Fail closed. NextAuth v4 requires a Session return value; fabricating
        // a user-less Session with a type assertion hides invalid authentication.
        throw new Error("Invalidated authentication session");
      }
      if (session.user) {
        session.user.id = token.id;
        session.user.role = token.role;
      }
      return session;
    },
  },
  providers: [Credentials({
    name: "Credentials",
    credentials: { email: { label: "Email", type: "text" }, password: { label: "Password", type: "password" } },
    authorize: authorizeCredentials,
  })],
};
