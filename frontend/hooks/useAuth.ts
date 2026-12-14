'use client';

import { useSession } from 'next-auth/react';
import { performSignOut } from '@/lib/auth-client';
import { useSafeMutation } from '@/hooks/useAsyncLifecycle';

interface User {
  id: string;
  username: string;
  email: string;
  name?: string;
  role: string;
}

export function useAuth() {
  const { data: session, status } = useSession();

  const user: User | null =
    session && session.user && !session.error
      ? {
          id: session.user.id,
          username: session.user.username || session.user.name || '',
          email: session.user.email || '',
          name: session.user.name || session.user.username || '',
          role: session.user.role || 'student',
        }
      : null;

  const isLoading = status === 'loading';
  const error = null;

  const signOutMutation = useSafeMutation(
    () => performSignOut({ callbackUrl: '/auth/signin' }),
    { keepPendingOnSuccess: true },
  );

  const login = async () => false;

  const logout = () => signOutMutation.run().catch(() => undefined);

  const register = async () => false;

  return {
    user,
    isLoading,
    isLoggingOut: signOutMutation.pending,
    error,
    login,
    logout,
    register,
  };
}
