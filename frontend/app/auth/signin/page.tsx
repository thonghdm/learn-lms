"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { SignInForm } from "@/components/auth/sign-in-form";
import { MainNav } from "@/components/layout/main-nav";
import { callbackDestination } from "@/lib/callback-url";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

import { SiteBrand } from "@/components/layout/site-brand";
import { useLocale } from "@/lib/i18n/use-locale";

export default function SignInPage() {
  const { t } = useLocale();
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated" && session && !session.error) {
      // The only redirect after sign-in, so it can't race the form. replace() keeps
      // Back from returning to a page that would redirect forward again.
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
        <div className="w-full max-w-md space-y-5">
          <div className="hidden items-center justify-center gap-2 md:flex">
            <SiteBrand />
          </div>
          {status === "unauthenticated" ? (
            <SignInForm />
          ) : (
            <LoadingRegion
              label={
                status === "authenticated"
                  ? t.learningUi.signingIn
                  : t.learningUi.checkingSession
              }
              className="w-full max-w-md space-y-6 rounded-xl border bg-card p-5 sm:p-8"
            >
              <div className="space-y-3">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-4 w-full" />
              </div>
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </LoadingRegion>
          )}
        </div>
      </main>
    </div>
  );
}
