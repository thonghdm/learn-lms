"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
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
    // An optional survey check must never trigger the shared client's automatic sign-out.
    const idle = window.setTimeout(() => {
      checked.current = token;
      fetch(url + "/check", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      })
        .then((response) =>
          response.ok
            ? (response.json() as Promise<PersonalityOverview>)
            : null,
        )
        .then((data) => {
          if (data?.invite) setOpen(true);
        })
        .catch(() => {});
    }, 250);
    return () => window.clearTimeout(idle);
  }, [pathname, token, url]);

  async function decide(decision: "DEFERRED" | "DECLINED") {
    if (!token || busy) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ decision }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error();
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={Boolean(token && open)} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{s.intro}</DialogTitle>
          <DialogDescription>{s.purpose}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{s.privacy}</p>
        {error && (
          <p role="alert" className="text-destructive">
            {s.error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/personality" onClick={() => setOpen(false)}>
              {s.start}
            </Link>
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void decide("DEFERRED")}
          >
            {s.later}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => void decide("DECLINED")}
          >
            {s.decline}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
