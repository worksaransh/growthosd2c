import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { checkSignIn } from "@/lib/access/sign-in";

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
