import { isAxiosError, isCancel } from "axios";
import type { Messages } from "@/lib/i18n";

export type ApiErrorKind =
  | "canceled"
  | "timeout"
  | "network"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "rate_limited"
  | "server"
  | "unknown";

function getErrorName(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    typeof (error as { name?: unknown }).name === "string"
  ) {
    return (error as { name: string }).name;
  }
  return undefined;
}

export class HttpResponseError extends Error {
  readonly status: number;
  readonly serverMessage?: string;

  constructor(status: number, serverMessage?: string) {
    super(serverMessage || `HTTP ${status}`);
    this.name = "HttpResponseError";
    this.status = status;
    this.serverMessage = serverMessage || undefined;
  }
}

export function isCanceledError(error: unknown): boolean {
  return isCancel(error) || getErrorName(error) === "AbortError";
}

function classifyStatus(status: number): ApiErrorKind {
  switch (status) {
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 409:
      return "conflict";
    case 400:
    case 422:
      return "validation";
    case 429:
      return "rate_limited";
    default:
      return status >= 500 ? "server" : "unknown";
  }
}

export function classifyApiError(error: unknown): {
  kind: ApiErrorKind;
  status?: number;
  serverMessage?: string;
  isUncertainOutcome: boolean;
} {
  if (isCanceledError(error))
    return { kind: "canceled", isUncertainOutcome: false };
  const errorName = getErrorName(error);
  if (errorName === "TimeoutError")
    return { kind: "timeout", isUncertainOutcome: true };
  if (errorName === "NetworkError")
    return { kind: "network", isUncertainOutcome: true };
  if (error instanceof HttpResponseError) {
    return {
      kind: classifyStatus(error.status),
      status: error.status,
      serverMessage: error.serverMessage,
      isUncertainOutcome: false,
    };
  }
  if (!isAxiosError<{ message?: unknown }>(error))
    return { kind: "unknown", isUncertainOutcome: false };
  if (error.response) {
    const { status, data } = error.response;
    const items = Array.isArray(data?.message) ? data.message : [data?.message];
    const serverMessage = items
      .filter(
        (item): item is string =>
          typeof item === "string" && Boolean(item.trim()),
      )
      .join(". ");
    return {
      kind: classifyStatus(status),
      status,
      serverMessage: serverMessage || undefined,
      isUncertainOutcome: false,
    };
  }
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return { kind: "timeout", isUncertainOutcome: true };
  }
  if (error.code === "ERR_NETWORK" || error.request) {
    return { kind: "network", isUncertainOutcome: true };
  }
  return { kind: "unknown", isUncertainOutcome: false };
}

export function getLocalizedApiError(
  error: unknown,
  t: Messages,
  options?: { fallback?: string; isCriticalNonIdempotent?: boolean },
): string {
  const { kind, serverMessage, isUncertainOutcome } = classifyApiError(error);
  const { loading, admin } = t.common;
  if (options?.isCriticalNonIdempotent && isUncertainOutcome)
    return loading.ambiguousOutcome;
  if (kind === "timeout") return loading.timeoutError;
  if (kind === "network") return loading.networkError;
  if (kind === "rate_limited") return loading.rateLimited;
  if (serverMessage) return serverMessage;
  if (kind === "unauthorized") return admin.unauthorized;
  if (kind === "forbidden") return admin.forbidden;
  if (kind === "not_found") return admin.notFound;
  if (kind === "conflict") return admin.conflict;
  if (kind === "validation") return admin.invalid;
  return options?.fallback ?? loading.errorFallback;
}
