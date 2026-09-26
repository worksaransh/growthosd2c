import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";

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

        // Milestone 2: single env-configured admin login. Replaced by a real
        // users table lookup once Milestone 3 lands the full data model.
        const adminEmail = process.env.AUTH_ADMIN_EMAIL;
        const adminPasswordHash = process.env.AUTH_ADMIN_PASSWORD_HASH;
        if (!adminEmail || !adminPasswordHash) {
          return null;
        }

        if (email.toLowerCase() !== adminEmail.toLowerCase()) {
          return null;
        }

        const valid = await bcrypt.compare(password, adminPasswordHash);
        if (!valid) {
          return null;
        }

        return { id: "admin", email: adminEmail };
      },
    }),
  ],
});
