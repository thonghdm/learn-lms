import NextAuth from 'next-auth';
import type { NextRequest } from 'next/server';
import { authOptions, getNextAuthSecret } from '@/lib/auth';

function handler(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  const handleAuth = NextAuth({ ...authOptions, secret: getNextAuthSecret() });
  return handleAuth(request, context);
}

export { handler as GET, handler as POST };
