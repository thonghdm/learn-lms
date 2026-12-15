export function extractFilename(
  contentDisposition?: string | null,
  fallback = "download",
): string {
  const plain = contentDisposition?.match(
    /(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i,
  );
  const filename = (plain?.[1] ?? plain?.[2])?.trim() || fallback;
  const encoded = contentDisposition?.match(
    /(?:^|;)\s*filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i,
  )?.[1];
  if (!encoded) return filename;
  try {
    return decodeURIComponent(encoded.trim());
  } catch {
    return filename;
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function openBlobInNewTab(blob: Blob, revokeAfterMs = 60000): void {
  const url = URL.createObjectURL(blob);
  try {
    window.open(url, "_blank", "noopener,noreferrer");
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  window.setTimeout(() => URL.revokeObjectURL(url), revokeAfterMs);
}
