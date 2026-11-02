import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";

// Compared against when the email is unknown, so a failed lookup costs the same as a wrong
// password and the response time doesn't reveal which emails have accounts.
const DUMMY_HASH = "$2b$12$XcSOaeQIWfQ5rOD5EFJB9eYKZAYR75hnvzqeNJec3Ajdr8FSIe/JK";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
      },
      async authorize(credentials) {
        const email = credentials?.email;
        const password = credentials?.password;
        if (typeof email !== "string" || typeof password !== "string") {
          return null;
        }

        const user = await db.user.findUnique({
          where: { email: email.trim().toLowerCase() },
        });
        const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
        // A disabled account gets the same answer as a wrong password, so the form doesn't say which accounts exist.
        if (!user || !valid || !user.isActive) {
          return null;
        }

        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          businessId: user.businessId,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.businessId = user.businessId;
        token.sv = user.sessionVersion ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id as string;
      session.user.businessId = token.businessId as string;
      session.user.sv = typeof token.sv === "number" ? token.sv : 0;
      return session;
    },
  },
});
