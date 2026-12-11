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
  const token = session?.accessToken;
  const url =
    (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001") +
    "/personality/invitation";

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
          if (!controller.signal.aborted && data?.invite) setOpen(true);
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{s.intro}</DialogTitle>
          <DialogDescription>{s.purpose}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{s.privacy}</p>
        {status === "error" && (
          <p role="alert" className="text-destructive">
            {s.error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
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
