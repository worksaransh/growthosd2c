import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      businessId: string;
      /** The account's session version when this session began; a password change invalidates older ones. */
      sv?: number;
    } & DefaultSession["user"];
  }

  interface User {
    businessId?: string;
    sessionVersion?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    businessId?: string;
    sv?: number;
  }
}
