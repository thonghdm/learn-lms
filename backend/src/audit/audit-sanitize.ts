import { Prisma } from '@prisma/client';

const SENSITIVE_KEY_PATTERN =
  /password|passwd|pwd|secret|token|authorization|cookie|apikey|api_key|privatekey|private_key|credential|smtppass|smtp_pass|passphrase/i;

function sanitizeNode(
  value: unknown,
  depth: number,
  maxDepth: number,
  seen: WeakSet<object>,
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= maxDepth) return '[TRUNCATED]';
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeNode(item, depth + 1, maxDepth, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitizeNode(v, depth + 1, maxDepth, seen);
    }
  }
  return out;
}

export function sanitizeAuditMetadata(
  value: unknown,
  maxDepth = 10,
): Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined;
  return sanitizeNode(
    value,
    0,
    maxDepth,
    new WeakSet<object>(),
  ) as Prisma.InputJsonValue;
}

export function sanitizeAuditErrorMessage(
  message?: string | null,
): string | null {
  if (!message) return null;
  const trimmed = message.slice(0, 1000);
  return trimmed
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, '$1 [REDACTED]')
    .replace(
      /((?:password|passwd|pwd|token|secret|api_key|apikey|authorization|passphrase)\s*[=:]\s*)([^\s,;]+)/gi,
      '$1[REDACTED]',
    );
}
