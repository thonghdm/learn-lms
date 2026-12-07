import { sanitizeRichHtml, stripHtmlToText } from "@/lib/html-text";
import { cn } from "@/lib/utils";

export function SafeRichText({
  html,
  fallback,
  className,
}: {
  html: string | null | undefined;
  fallback?: string;
  className?: string;
}) {
  const hasContent = Boolean(stripHtmlToText(html));
  if (!hasContent) {
    return fallback ? (
      <p className={cn("text-sm text-muted-foreground", className)}>
        {fallback}
      </p>
    ) : null;
  }

  return (
    <div
      className={cn("admin-rich-content", className)}
      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }}
    />
  );
}
