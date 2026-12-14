import { DefaultSession, DefaultUser } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username?: string;
      accessToken: string;
      role: string;
    } & DefaultSession["user"];
    accessToken: string;
    accessTokenExpires?: number;
    error?: string;
  }

  interface User extends DefaultUser {
    username?: string;
    accessToken: string;
    accessTokenExpires?: number;
    role: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accessToken: string;
    accessTokenExpires?: number;
    id: string;
    username?: string;
    role: string;
    error?: string;
  }
}
