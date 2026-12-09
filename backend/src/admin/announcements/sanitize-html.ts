const allowedTags = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'hr',
]);

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeImageSrc(src: string): boolean {
  return /^(?:https?:\/\/[^\s<>"]+|\/(?:api\/)?(?:media|images)\/[^\s<>"]+)$/i.test(src);
}

export function sanitizeAnnouncementHtml(input: string) {
  return input
    .replace(
      /<(script|iframe|object|embed|style|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      '',
    )
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/(<[^>]*>)/g)
    .map((part) => {
      const match = /^<\s*(\/?)\s*([a-z0-9]+)([\s\S]*?)>$/i.exec(part);
      if (match) {
        const slash = match[1];
        const tag = match[2].toLowerCase();
        const rawAttrs = match[3] ?? '';

        if (tag === 'img') {
          if (slash) return '';
          const srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(rawAttrs);
          const src = (srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3] ?? '').trim();
          if (!isSafeImageSrc(src)) return '';
          const altMatch = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(rawAttrs);
          const alt = (altMatch?.[1] ?? altMatch?.[2] ?? '').trim();
          return `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" />`;
        }

        if (tag === 'a') {
          if (slash) return '</a>';
          const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(rawAttrs);
          const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
          if (!/^https?:\/\/[^\s<>"]+$/i.test(href)) return '<a>';
          return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`;
        }

        if (!allowedTags.has(tag)) return '';
        if (slash && (tag === 'br' || tag === 'hr')) return '';
        return '<' + slash + tag + '>';
      }
      return escapeAttr(part);
    })
    .join('');
}
