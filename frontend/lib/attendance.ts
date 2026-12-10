import api from "./api";
import type {
  AttendanceQr,
  AttendanceResolve,
  AttendanceRoster,
  AttendanceStatus,
  OfflineSession,
} from "@/types/attendance";
export const fetchAttendanceSessions = async () =>
  (await api.get<OfflineSession[]>("/team-center/attendance/sessions")).data;
export const attendancePath = (id: string) =>
  `/team-center/attendance/sessions/${encodeURIComponent(id)}`;
export const changeAttendanceState = (
  id: string,
  action: "start-checkin" | "start-checkout" | "close",
) => api.post(`${attendancePath(id)}/${action}`);
export const fetchAttendanceQr = async (id: string) =>
  (await api.get<AttendanceQr>(`${attendancePath(id)}/qr`)).data;
export const fetchAttendanceRoster = async (
  id: string,
  params: { filter: string; search: string; page: number; pageSize: number },
) =>
  (await api.get<AttendanceRoster>(`${attendancePath(id)}/roster`, { params }))
    .data;
export const manualAttendance = (
  id: string,
  userId: string,
  status: AttendanceStatus,
  note: string,
  basePath = attendancePath(id),
) =>
  api.patch(`${basePath}/roster/${encodeURIComponent(userId)}`, {
    status,
    note,
  });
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
    return new Intl.DateTimeFormat(intlTag, { ...options, timeZone: "UTC" }).format(
      new Date(value),
    );
  }
};
export const cancelAttendance = (
  id: string,
  userId: string,
  note: string,
  basePath = attendancePath(id),
) =>
  api.patch(`${basePath}/roster/${encodeURIComponent(userId)}/cancel`, { note });
export async function saveProctorSignature(
  id: string,
  signature: Blob,
  basePath = attendancePath(id),
) {
  const form = new FormData();
  form.set("signature", signature, "signature.png");
  await api.post(`${basePath}/proctor-signature`, form, {
    headers: { "Content-Type": undefined },
  });
}
export const resolveAttendance = async (token: string) =>
  (
    await api.get<AttendanceResolve>("/learner/attendance/resolve", {
      params: { token },
    })
  ).data;
export async function submitAttendance(token: string, signature?: Blob | null) {
  const form = new FormData();
  form.set("token", token);
  if (signature) form.set("signature", signature, "signature.png");
  return (
    await api.post<{ status: AttendanceStatus; alreadyRecorded: boolean }>(
      "/learner/attendance/submit",
      form,
      { headers: { "Content-Type": undefined } },
    )
  ).data;
}
