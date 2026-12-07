export function sanitizeSmtpResponse(
  response: unknown,
  secrets: unknown[] = [],
): string | null {
  if (typeof response !== 'string') return null;
  let text = response.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  for (const secret of secrets)
    if (typeof secret === 'string' && secret)
      text = text.split(secret).join('[redacted]');
  text = text
    .replace(/(?:smtp|smtps):\/\/\S+/gi, '[redacted]')
    .replace(
      /\b(?:password|authorization|auth|token|secret)\s*[:=]\s*\S+/gi,
      '[redacted]',
    );
  return text.slice(0, 500) || null;
}
