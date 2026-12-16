import { formatBytes } from "./utils";
import { isAxiosError } from "axios";
import type { Messages } from "@/lib/i18n";
import type { MediaUploadContext } from "@/types/admin-tags-media";
import { enterpriseError } from "./admin-enterprise";

export const IMAGE_URL_REGEX = /^(https?:\/\/.+|\/(?:images|media)\/.+)$/i;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MEDIA_ACCEPT = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
];
export function mediaUrl(url: string) {
  if (!url.startsWith("/media/")) return url;
  return `/api/bff${url}`;
}
export function acceptsMime(mime: string, accept?: string[]) {
  return (
    !accept?.length ||
    accept.some((type) =>
      type.endsWith("/*") ? mime.startsWith(type.slice(0, -1)) : type === mime,
    )
  );
}
export function formatMediaSize(
  bytes: number,
  intlTag: string,
  units: Messages["media"]["units"],
) {
  return formatBytes(bytes, intlTag, units);
}
export function appendUploadContext(
  body: FormData,
  context?: MediaUploadContext,
) {
  if (!context) return;
  if (context.purpose) body.append("purpose", context.purpose);
  if (context.courseId) body.append("courseId", context.courseId);
  if (context.lessonId) body.append("lessonId", context.lessonId);
  if (context.programId) body.append("programId", context.programId);
  if (context.userId) body.append("userId", context.userId);
}
export function mediaError(error: unknown, t: Messages) {
  if (isAxiosError(error) && error.response?.status === 413)
    return t.media.tooLarge;
  if (isAxiosError(error) && error.response?.status === 400)
    return t.media.invalidUpload;
  if (isAxiosError(error) && error.response?.status === 409)
    return t.media.conflict;
  return enterpriseError(error, t);
}
