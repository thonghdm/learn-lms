"use client";

import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import { Suspense } from "react";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Building2, Info } from "lucide-react";
import { MainNav } from "@/components/layout/main-nav";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, ButtonLoading } from "@/components/ui/button";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { LoadingOverlay, PageLoading } from "@/components/ui/loading";
import { FormAlert } from "@/components/admin/admin-ui";
import { organizationRequest, panel } from "@/lib/organizations";

export default function JoinOrganization() {
  return (
    <Suspense fallback={<PageLoading variant="form" />}>
      <InvitationForm />
    </Suspense>
  );
}

function InvitationForm() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { t } = useLocale();
  const d = t.organizationWorkspace;
  const token = useSearchParams().get("token") ?? "";
  const callbackUrl = encodeURIComponent(
    "/organizations/join?token=" + encodeURIComponent(token),
  );
  const accept = useSafeMutation(
    async (accessToken: string, invitationToken: string) => {
      const result = await organizationRequest<{ organizationId: string }>(
        accessToken,
        "/invitations/accept",
        "POST",
        { token: invitationToken },
      );
      router.push("/organizations/" + result.organizationId);
    },
    { keepPendingOnSuccess: true },
  );

  return (
    <div className="flex min-h-screen flex-col">
      <MainNav />
      <LoadingOverlay
        open={accept.pending}
        scope="fullscreen"
        blocking
        label={t.common.loading.confirming}
      />
      <main
        id="main-content"
        className="container-page flex flex-1 items-start justify-center py-12 sm:py-20"
      >
        <div className={`${panel} w-full max-w-lg`}>
          <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Building2 aria-hidden="true" className="size-5" />
          </span>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">{d.join}</h1>
            <p className="text-sm leading-6 text-muted-foreground">
              {d.joinHint}
            </p>
          </div>

          {token === "" && (
            <Alert variant="info">
              <Info aria-hidden="true" />
              <AlertDescription>{d.missingInvitation}</AlertDescription>
            </Alert>
          )}

          <FormAlert
            message={
              accept.error
                ? getLocalizedApiError(accept.error, t, {
                    isCriticalNonIdempotent: true,
                  })
                : status === "authenticated" && !session?.accessToken
                  ? t.common.admin.unauthorized
                  : null
            }
          />

          {status === "loading" ? (
            <LoadingRegion
              label={t.common.loading.section}
              className="space-y-3"
            >
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-9 w-36" />
            </LoadingRegion>
          ) : !session ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild>
                <Link href={`/auth/signin?callbackUrl=${callbackUrl}`}>
                  {t.teamCenter.signIn}
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/auth/signup?callbackUrl=${callbackUrl}`}>
                  {d.signup}
                </Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                {d.signedInAs}{" "}
                <span className="font-medium text-foreground">
                  {session.user.email}
                </span>
              </p>
              <ButtonLoading
                disabled={!token || !session.accessToken}
                loading={accept.pending}
                loadingText={t.common.loading.confirming}
                onClick={() => {
                  if (token && session.accessToken)
                    void accept
                      .run(session.accessToken, token)
                      .catch(() => undefined);
                }}
              >
                {d.accept}
              </ButtonLoading>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
