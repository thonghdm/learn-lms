"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocale } from "@/lib/i18n/use-locale";
import type { PersonalityOverview } from "@/lib/personality";

export function PersonalityInvitation() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { t } = useLocale();
  const s = t.personality;
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<"later" | "decline" | null>(null);
  const checked = useRef<string | null>(null);
  const shown = useRef<string | null>(null);
  const token = session?.error ? undefined : session?.accessToken;
  const url = "/api/bff/personality/invitation";

  useEffect(() => {
    if (
      !token ||
      pathname.startsWith("/auth") ||
      pathname.startsWith("/personality") ||
      checked.current === token
    )
      return;
    const controller = new AbortController();
    const idle = window.setTimeout(() => {
      fetch(url + "/check", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
      })
        .then((response) =>
          response.ok
            ? (response.json() as Promise<PersonalityOverview>)
            : null,
        )
        .then((data) => {
          if (!controller.signal.aborted && data?.invite) {
            setOpen(true);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) checked.current = token;
        });
    }, 250);
    return () => {
      window.clearTimeout(idle);
      controller.abort();
    };
  }, [pathname, token, url]);

  useEffect(() => {
    if (!open || !token || shown.current === token) return;
    const controller = new AbortController();
    shown.current = token;
    void fetch(url + "/shown", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
    }).catch(() => {
      if (!controller.signal.aborted) shown.current = null;
    });
    return () => controller.abort();
  }, [open, token, url]);

  const { run, pending, status } = useSafeMutation(async (next: "later" | "decline") => {
    if (!token) return;
    setAction(next);
    const response = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ decision: next === "later" ? "DEFERRED" : "DECLINED" }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error();
    setOpen(false);
  });

  return (
    <Dialog open={Boolean(token && open)} onOpenChange={(next) => {
      if (!pending) setOpen(next);
    }}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="viewport-dialog overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 border-b p-4 pr-14 sm:p-6 sm:pr-14">
          <DialogTitle>{s.intro}</DialogTitle>
          <DialogDescription>{s.purpose}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
          <p className="text-sm text-muted-foreground">{s.privacy}</p>
          {status === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {s.error}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          {pending ? (
            <Button disabled>{s.start}</Button>
          ) : (
            <Button asChild>
              <Link href="/personality" onClick={() => setOpen(false)}>
                {s.start}
              </Link>
            </Button>
          )}
          <ButtonLoading
            variant="outline"
            disabled={pending}
            loading={pending && action === "later"}
            loadingText={t.common.loading.saving}
            onClick={() => void run("later").catch(() => undefined)}
          >
            {s.later}
          </ButtonLoading>
          <ButtonLoading
            variant="ghost"
            disabled={pending}
            loading={pending && action === "decline"}
            loadingText={t.common.loading.saving}
            onClick={() => void run("decline").catch(() => undefined)}
          >
            {s.decline}
          </ButtonLoading>
        </div>
      </DialogContent>
    </Dialog>
  );
}
