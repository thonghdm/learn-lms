export const MAX_VIDEO_DURATION_SECONDS = 86_400;

export function formatVideoDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function parseVideoDuration(raw: string): {
  seconds: number | null;
  error: "format" | "range" | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { seconds: null, error: null };

  const match = /^(\d+):([0-5]\d)$/.exec(trimmed);
  if (!match) return { seconds: null, error: "format" };

  const mins = Number.parseInt(match[1], 10);
  const secs = Number.parseInt(match[2], 10);
  const total = mins * 60 + secs;
  if (!Number.isSafeInteger(total) || total < 1 || total > MAX_VIDEO_DURATION_SECONDS) {
    return { seconds: null, error: "range" };
  }
  return { seconds: total, error: null };
}

export function readVideoFileDuration(url: string): Promise<number | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      video.load();
    };

    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const onLoaded = () => {
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        finish(null);
        return;
      }
      const rounded = Math.min(
        MAX_VIDEO_DURATION_SECONDS,
        Math.max(1, Math.round(duration)),
      );
      finish(rounded);
    };

    const onError = () => finish(null);

    const timer = window.setTimeout(() => finish(null), 8_000);
    video.preload = "metadata";
    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("error", onError);
    video.src = url;
  });
}
