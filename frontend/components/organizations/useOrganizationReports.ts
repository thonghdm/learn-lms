import { HttpResponseError } from "@/lib/api-error";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { downloadBlob, extractFilename } from "@/lib/blob-utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { Organization, organizationRequest, Report } from "@/lib/organizations";

export function useOrganizationReports({
  id,
  accessToken,
  tab,
  organization,
}: {
  id: string;
  accessToken?: string;
  tab: string;
  organization: Organization | undefined;
}) {
  const token = accessToken || "";
  const [filters, setFilters] = useState<Record<string, string>>({});
  const exportRequest = useRef<AbortController | null>(null);
  useEffect(() => () => exportRequest.current?.abort(), [id, accessToken]);
  const api = useCallback(
    <T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal) =>
      organizationRequest<T>(token, `/${id}${path}`, method, body, signal),
    [token, id],
  );
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  ).toString();

  const hasReports = Boolean(
    organization?.id === id &&
    organization.modules.includes("reports") &&
    ["admin", "manager"].includes(organization.role),
  );
  const reports = useAsyncResource(
    (signal) => api<Report>("/reports?" + query, "GET", undefined, signal),
    [query],
    {
      enabled: Boolean(token && tab === "reports" && hasReports),
      keepPreviousData: true,
      preserveDataOnError: true,
    },
  );
  const report = reports.data;
  const reportError = reports.error ?? reports.backgroundError;
  const exportCsv = useSafeMutation(async () => {
    const controller = new AbortController();
    exportRequest.current = controller;
    try {
      const response = await fetch(
        (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001") +
          "/organizations/" +
          id +
          "/reports.csv?" +
          query,
        {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(30_000),
          ]),
        },
      ).catch((failure: unknown) => {
        if (failure instanceof TypeError)
          throw new DOMException(failure.message, "NetworkError");
        throw failure;
      });
      if (!response.ok) throw new HttpResponseError(response.status);
      downloadBlob(
        await response.blob(),
        extractFilename(
          response.headers.get("content-disposition"),
          "training-report.csv",
        ),
      );
    } finally {
      exportRequest.current = null;
    }
  });
  return {
    query,
    reports,
    report,
    reportError,
    exportCsv,
    filters,
    setFilters,
  };
}
