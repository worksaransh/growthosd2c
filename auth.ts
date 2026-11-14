import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { checkResync, SESSION_IDLE_SECONDS, SESSION_REFRESH_SECONDS } from "@/lib/access/session-policy";
import { checkSignIn } from "@/lib/access/sign-in";
import { db } from "@/lib/db";

// The sign-in form reads these `code`s back off the error to know what to show next. They go into a URL when a
// redirect carries them, so they say what step comes next and nothing about the account.
class TwoStepRequired extends CredentialsSignin {
  code = "two_step_required";
}
class InvalidCode extends CredentialsSignin {
  code = "invalid_code";
}
class AccountPaused extends CredentialsSignin {
  code = "paused";
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  trustHost: true,
  // 7 days from the last visit (extended at most once a day), and never past 30 days from sign-in: see lib/access/session-policy.ts.
  session: { strategy: "jwt", maxAge: SESSION_IDLE_SECONDS, updateAge: SESSION_REFRESH_SECONDS },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
        code: {},
      },
      async authorize(credentials) {
        const { email, password, code } = credentials ?? {};
        if (typeof email !== "string" || typeof password !== "string") {
          return null;
        }

        // Everything that decides whether this is a person who may sign in lives in lib/access/sign-in.ts.
        const result = await checkSignIn({ email, password, code: typeof code === "string" ? code : null });
        if (result.ok) return result.user;

        switch (result.reason) {
          case "two_step_required":
            throw new TwoStepRequired();
          case "invalid_code":
            throw new InvalidCode();
          case "locked":
            throw new AccountPaused();
          default:
            // Unknown account, disabled account and wrong password all look the same from outside.
            return null;
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.businessId = user.businessId;
        token.sv = user.sessionVersion ?? 0;
        token.signedAt = Date.now();
      }
      // A session made before sign-in times were kept counts from its first refresh.
      token.signedAt ??= Date.now();
      // The person who has just changed their own security settings (two-step on or off, new recovery codes) ends their other sessions by raising
      // the account's session version, and this session takes the new version. Only with a proof the server made a moment ago: a refresh asked
      // for by a client, or by an old cookie, carries none and changes nothing.
      if (trigger === "update" && typeof token.id === "string") {
        const row = await db.user.findUnique({ where: { id: token.id }, select: { sessionVersion: true, isActive: true } });
        const resync = (session as { resync?: unknown } | null)?.resync;
        if (row?.isActive && checkResync(resync, token.id, row.sessionVersion)) token.sv = row.sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id as string;
      session.user.businessId = token.businessId as string;
      session.user.sv = typeof token.sv === "number" ? token.sv : 0;
      session.user.signedAt = typeof token.signedAt === "number" ? token.signedAt : undefined;
      return session;
    },
  },
});
