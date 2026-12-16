"use client";

import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { classifyApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";

type SyncPage = {
  success: number;
  skipped: number;
  failed: number;
  reason: "INELIGIBLE" | "NO_MATCH" | null;
  nextAfter: string | null;
};

export function AssignmentSyncButton({ id, reload }: { id: string; reload: () => void }) {
  const { t } = useLocale();
  const a = t.courseAssignments;
  const [after, setAfter] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function sync() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const { data } = await api.post<SyncPage>(`/admin/course-assignments/${id}/sync`, after ? { after } : {});
      setAfter(data.nextAfter);
      if (data.reason) toast.info(data.reason === "INELIGIBLE" ? a.syncIneligible : a.syncEmpty);
      else toast.success(a.syncResult(data.success, data.skipped, data.failed), {
        description: data.nextAfter ? a.syncNext : undefined,
      });
      reload();
    } catch (error) {
      if (classifyApiError(error).isUncertainOutcome) {
        toast.error(t.common.loading.ambiguousOutcome);
        reload();
      } else toast.error(a.syncFailed);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" size="sm" className="me-2" onClick={sync} disabled={busy} aria-busy={busy}>
      <RefreshCw aria-hidden="true" className={busy ? "animate-spin" : undefined} />
      {after ? a.syncNext : a.sync}
    </Button>
  );
}
