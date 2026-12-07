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
  'pre',
  'code',
  'hr',
]);
export function sanitizeAnnouncementHtml(input: string) {
  // Escape first, then restore only exact attribute-free formatting tags.
  // No user-provided attributes, URLs, SVG, or active content can survive.
  return input
    .replace(
      /<(script|iframe|object|embed|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      '',
    )
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/(<[^>]*>)/g)
    .map((part) => {
      const match = /^<\s*(\/?)\s*([a-z0-9]+)\b[^>]*>$/i.exec(part);
      if (match) {
        const tag = match[2].toLowerCase();
        return allowedTags.has(tag) ? '<' + match[1] + tag + '>' : '';
      }
      return part
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    })
    .join('');
}
