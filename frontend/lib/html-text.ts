const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
  "a",
  "img",
]);

function isSafeImageSrc(src: string): boolean {
  return /^(?:https?:\/\/[^\s<>"]+|\/(?:api\/)?(?:media|images)\/[^\s<>"]+)$/i.test(
    src,
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Convert stored rich HTML or plain text into clean readable plain text
 * (useful for character counts, card snippets, and SEO descriptions).
 */
export function stripHtmlToText(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Convert plain text with newlines into simple paragraph HTML when loading
 * legacy plain-text descriptions into the rich text editor or viewer.
 */
export function toEditorHtml(input: string | null | undefined): string {
  if (!input) return "";
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (
    /<\/?(p|div|h[1-6]|ul|ol|li|blockquote|strong|em|u|br|a|img)\b/i.test(
      trimmed,
    )
  ) {
    return input;
  }
  const escaped = escapeHtml(input);
  return escaped
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/**
 * Strictly allowlist-sanitize rich HTML for safe rendering in detail views.
 * Only permits safe formatting tags and http(s) links; strips scripts, styles,
 * iframes, event handlers, and all other attributes.
 */
export function sanitizeRichHtml(input: string | null | undefined): string {
  const html = toEditorHtml(input);
  if (!html) return "";

  const withoutDangerousBlocks = html.replace(
    /<\s*(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );

  return withoutDangerousBlocks.replace(
    /<\s*(\/?)\s*([a-z0-9]+)([^>]*)>/gi,
    (_full, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";
      if (slash) return tag === "br" || tag === "img" ? "" : `</${tag}>`;
      if (tag === "br") return "<br />";
      if (tag === "img") {
        const srcMatch = rawAttrs.match(
          /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i,
        );
        const src = (
          srcMatch?.[1] ??
          srcMatch?.[2] ??
          srcMatch?.[3] ??
          ""
        ).trim();
        if (!isSafeImageSrc(src)) return "";
        const altMatch = rawAttrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const alt = (altMatch?.[1] ?? altMatch?.[2] ?? "").trim();
        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" />`;
      }
      if (tag === "a") {
        const hrefMatch = rawAttrs.match(
          /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i,
        );
        const href = (
          hrefMatch?.[1] ??
          hrefMatch?.[2] ??
          hrefMatch?.[3] ??
          ""
        ).trim();
        if (!/^https?:\/\/[^\s<>"]+$/i.test(href)) return "<a>";
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`;
      }
      return `<${tag}>`;
    },
  );
}
