import { AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import axios from "axios";
import {
  getBackendInternalUrl,
  getInternalApiKey,
  INTERNAL_API_KEY_HEADER,
} from "./bff";

const SESSION_MAX_AGE_SECONDS = 24 * 60 * 60;

const INSECURE_PRODUCTION_SECRETS = new Set([
  "your-secret-here-replace-in-production",
  "replace-with-your-own-random-secret",
  "change-me-in-production",
  "development-only-change-before-deploying",
]);

function profileName(user: {
  firstName?: string;
  lastName?: string;
  username: string;
}) {
  return (
    [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username
  );
}

export function decodeJwtExpMs(token: string): number {
  const fallback = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  try {
    const parts = token.split(".");
    if (parts.length < 2) return fallback;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(
      Buffer.from(padded, "base64").toString("utf8"),
    ) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp * 1000 : fallback;
  } catch {
    return fallback;
  }
}

export function getNextAuthSecret() {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (
      !secret ||
      Buffer.byteLength(secret) < 32 ||
      INSECURE_PRODUCTION_SECRETS.has(secret)
    ) {
      throw new Error(
        "NEXTAUTH_SECRET must be a unique random secret of at least 32 bytes in production",
      );
    }
    const jwtSecret = process.env.JWT_SECRET?.trim();
    if (jwtSecret && jwtSecret === secret) {
      throw new Error(
        "NEXTAUTH_SECRET must be independent from JWT_SECRET in production",
      );
    }
  }
  return secret || undefined;
}

export const authOptions: AuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        const username = credentials?.username?.trim();
        const password = credentials?.password;
        if (!username || !password) {
          throw new Error("AUTH_INVALID_CREDENTIALS");
        }

        const reqHeaders = (req?.headers ?? {}) as Record<
          string,
          string | string[] | undefined
        >;
        const trustProxy = process.env.TRUST_PROXY === "true";
        const rawForwarded = trustProxy ? reqHeaders["x-forwarded-for"] : undefined;
        const forwardedIp = Array.isArray(rawForwarded)
          ? rawForwarded[0]
          : typeof rawForwarded === "string"
            ? rawForwarded.split(",")[0]?.trim()
            : trustProxy && typeof reqHeaders["x-real-ip"] === "string"
              ? reqHeaders["x-real-ip"].trim()
              : undefined;

        try {
          const response = await axios.post(
            `${getBackendInternalUrl()}/auth/login`,
            {
              username,
              password,
            },
            {
              timeout: 15_000,
              headers: {
                [INTERNAL_API_KEY_HEADER]: getInternalApiKey(),
                ...(forwardedIp ? { "x-forwarded-for": forwardedIp } : {}),
              },
            },
          );

          const data = response.data;

          if (data && data.access_token) {
            return {
              id: data.user.id.toString(),
              username: data.user.username,
              email: data.user.email,
              name: profileName(data.user),
              role: data.user.role,
              accessToken: data.access_token,
              accessTokenExpires: decodeJwtExpMs(data.access_token),
            };
          }

          throw new Error("AUTH_INVALID_CREDENTIALS");
        } catch (error: unknown) {
          if (axios.isAxiosError(error)) {
            const status = error.response?.status;
            if (status === 401 || status === 400) {
              throw new Error("AUTH_INVALID_CREDENTIALS");
            }
            if (status === 429) {
              throw new Error("AUTH_RATE_LIMITED");
            }
            if (status && status >= 500) {
              throw new Error("AUTH_SERVER_ERROR");
            }
            if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
              throw new Error("AUTH_TIMEOUT");
            }
            if (error.code === "ERR_NETWORK" || error.request) {
              throw new Error("AUTH_NETWORK_ERROR");
            }
          }
          throw new Error(
            error instanceof Error ? error.message : "AUTH_SERVER_ERROR",
          );
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id;
        token.username = user.username;
        token.email = user.email;
        token.name = user.name;
        token.role = user.role;
        token.accessToken = user.accessToken;
        token.accessTokenExpires =
          user.accessTokenExpires ?? decodeJwtExpMs(user.accessToken);
        token.error = undefined;
      }
      if (
        typeof token.accessTokenExpires === "number" &&
        Date.now() >= token.accessTokenExpires
      ) {
        token.error = "TokenExpired";
        token.accessToken = "";
        return token;
      }
      if (trigger === "update" && typeof token.accessToken === "string" && token.accessToken) {
        try {
          const { data } = await axios.get(
            `${getBackendInternalUrl()}/users/profile`,
            {
              headers: {
                Authorization: `Bearer ${token.accessToken}`,
                [INTERNAL_API_KEY_HEADER]: getInternalApiKey(),
              },
              timeout: 10_000,
            },
          );
          token.name = profileName(data);
          token.username = data.username ?? token.username;
          token.email = data.email ?? token.email;
          token.role = data.role ?? token.role;
          token.error = undefined;
        } catch (error: unknown) {
          if (axios.isAxiosError(error) && error.response?.status === 401) {
            token.error = "TokenExpired";
            token.accessToken = "";
          }
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string;
        session.user.username = token.username;
        session.user.email = token.email as string;
        session.user.name = token.name as string;
        session.user.role = token.role as string;
        session.accessToken = token.accessToken as string;
        session.accessTokenExpires = token.accessTokenExpires;
        session.error = token.error;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/signin",
    error: "/auth/signin",
  },
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  debug: process.env.NODE_ENV === "development",
};
