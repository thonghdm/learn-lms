import { AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import axios from "axios";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

function profileName(user: { firstName?: string; lastName?: string; username: string }) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username;
}

export function getNextAuthSecret() {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (
    process.env.NODE_ENV === "production" &&
    (!secret ||
      Buffer.byteLength(secret) < 32 ||
      secret === "your-secret-here-replace-in-production" ||
      secret === "replace-with-your-own-random-secret")
  ) {
    throw new Error("NEXTAUTH_SECRET must be a unique random secret of at least 32 bytes in production");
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
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) {
          throw new Error("Username and password are required");
        }

        try {
          const response = await axios.post(`${API_URL}/auth/login`, {
            username: credentials.username,
            password: credentials.password,
          }, { timeout: 15_000 });

          const data = response.data;

          if (data && data.access_token) {
            // Return user with token that we'll use to set in the session
            return {
              id: data.user.id.toString(),
              email: data.user.email,
              name: profileName(data.user),
              role: data.user.role,
              accessToken: data.access_token,
            };
          }

          return null;
        } catch (error: unknown) {
          // Handle errors from the API
          if (axios.isAxiosError(error) && error.response) {
            // The request was made and the server responded with a status code
            // that falls out of the range of 2xx
            const message =
              error.response.data?.message || error.response.statusText;
            throw new Error(message);
          } else if (axios.isAxiosError(error) && error.request) {
            // The request was made but no response was received
            throw new Error("No response received from authentication server");
          } else {
            // Something happened in setting up the request
            throw new Error(
              error instanceof Error ? error.message : "Authentication failed",
            );
          }
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      // Initial sign in
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.name = user.name;
        token.role = user.role;
        token.accessToken = user.accessToken;
      }
      if (trigger === "update" && typeof token.accessToken === "string") {
        try {
          const { data } = await axios.get(`${API_URL}/users/profile`, {
            headers: { Authorization: `Bearer ${token.accessToken}` },
            timeout: 10_000,
          });
          token.name = profileName(data);
        } catch {
          // Keep the current session if its display name cannot be refreshed.
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string;
        session.user.email = token.email as string;
        session.user.name = token.name as string;
        session.user.role = token.role as string;
        session.accessToken = token.accessToken as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  debug: process.env.NODE_ENV === "development",
};
