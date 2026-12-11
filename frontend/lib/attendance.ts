import { uploadProgress } from "./upload-progress";
import api from "./api";
import type {
  AttendanceQr,
  AttendanceResolve,
  AttendanceRoster,
  AttendanceStatus,
  OfflineSession,
} from "@/types/attendance";
export const fetchAttendanceSessions = async (signal?: AbortSignal) =>
  (
    await api.get<OfflineSession[]>("/team-center/attendance/sessions", {
      signal,
    })
  ).data;
export const attendancePath = (id: string) =>
  `/team-center/attendance/sessions/${encodeURIComponent(id)}`;
export const changeAttendanceState = (
  id: string,
  action: "start-checkin" | "start-checkout" | "close",
) => api.post(`${attendancePath(id)}/${action}`);
export const fetchAttendanceQr = async (id: string, signal?: AbortSignal) =>
  (await api.get<AttendanceQr>(`${attendancePath(id)}/qr`, { signal })).data;
export const fetchAttendanceRoster = async (
  id: string,
  params: { filter: string; search: string; page: number; pageSize: number },
  signal?: AbortSignal,
) =>
  (
    await api.get<AttendanceRoster>(`${attendancePath(id)}/roster`, {
      params,
      signal,
    })
  ).data;
export const manualAttendance = (
  id: string,
  userId: string,
  status: AttendanceStatus,
  note: string,
  basePath = attendancePath(id),
  signal?: AbortSignal,
) =>
  api.patch(
    `${basePath}/roster/${encodeURIComponent(userId)}`,
    {
      status,
      note,
    },
    { signal },
  );
export const formatSessionDateTime = (
  value: string,
  intlTag: string,
  timeZone = "UTC",
  variant: "short" | "medium" = "short",
) => {
  const localZone =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : undefined;
  const resolvedZone =
    !timeZone || timeZone === "UTC" ? localZone || "UTC" : timeZone;
  const options: Intl.DateTimeFormatOptions = {
    year: variant === "medium" ? "numeric" : "2-digit",
    month: variant === "medium" ? "short" : "2-digit",
    day: variant === "medium" ? "numeric" : "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: resolvedZone,
    timeZoneName: variant === "short" ? "short" : undefined,
  };
  try {
    return new Intl.DateTimeFormat(intlTag, options).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat(intlTag, {
      ...options,
      timeZone: "UTC",
    }).format(new Date(value));
  }
};
export const cancelAttendance = (
  id: string,
  userId: string,
  note: string,
  basePath = attendancePath(id),
  signal?: AbortSignal,
) =>
  api.patch(
    `${basePath}/roster/${encodeURIComponent(userId)}/cancel`,
    {
      note,
    },
    { signal },
  );
export async function saveProctorSignature(
  id: string,
  signature: Blob,
  basePath = attendancePath(id),
  onUploadProgress?: (percent: number) => void,
) {
  const form = new FormData();
  form.set("signature", signature, "signature.png");
  await api.post(`${basePath}/proctor-signature`, form, {
    headers: { "Content-Type": undefined },
    onUploadProgress: uploadProgress(onUploadProgress),
  });
}
export const resolveAttendance = async (token: string, signal?: AbortSignal) =>
  (
    await api.get<AttendanceResolve>("/learner/attendance/resolve", {
      params: { token },
      signal,
    })
  ).data;
export async function submitAttendance(
  token: string,
  signature?: Blob | null,
  onUploadProgress?: (percent: number) => void,
) {
  const form = new FormData();
  form.set("token", token);
  if (signature) form.set("signature", signature, "signature.png");
  return (
    await api.post<{ status: AttendanceStatus; alreadyRecorded: boolean }>(
      "/learner/attendance/submit",
      form,
      {
        headers: { "Content-Type": undefined },
        onUploadProgress: uploadProgress(onUploadProgress),
      },
    )
  ).data;
}
