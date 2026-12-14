"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { MainNav } from "@/components/layout/main-nav";
import { callbackDestination } from "@/lib/callback-url";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/use-locale";

export default function SignUpPage() {
  const { t } = useLocale();
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated" && session && !session.error) {
      router.replace(
        callbackDestination(window.location.search, window.location.origin),
      );
    }
  }, [status, session, router]);

  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <main
        id="main-content"
        className="flex flex-1 items-start justify-center px-4 py-4 sm:py-10 md:items-center md:py-16"
      >
        {status === "unauthenticated" ? (
          <SignUpForm />
        ) : (
          <LoadingRegion
            label={
              status === "authenticated"
                ? t.learningUi.signingIn
                : t.learningUi.checkingSession
            }
            className="w-full max-w-lg space-y-6 rounded-xl border bg-card p-5 sm:p-8"
          >
            <div className="space-y-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-4 w-full" />
            </div>
            <div className="space-y-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </LoadingRegion>
        )}
      </main>
    </div>
  );
}
