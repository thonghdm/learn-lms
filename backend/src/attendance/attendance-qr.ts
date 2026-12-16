import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

export type AttendancePhase = 'IN' | 'OUT';
export function signAttendanceToken(
  id: string,
  phase: AttendancePhase,
  secret: string,
  bucket = Math.floor(Date.now() / 60000),
) {
  const payload = `${id}:${phase}:${bucket}`;
  return `${payload}:${createHmac('sha256', secret).update(payload).digest('hex')}`;
}
export function parseAttendanceToken(token: string) {
  const [id, phase, rawBucket, signature, extra] = token.split(':');
  const bucket = Number(rawBucket);
  if (
    extra !== undefined ||
    String(bucket) !== rawBucket ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      id ?? '',
    ) ||
    !/^\d+$/.test(rawBucket ?? '') ||
    !['IN', 'OUT'].includes(phase) ||
    !Number.isSafeInteger(bucket) ||
    !/^[a-f0-9]{64}$/.test(signature ?? '')
  )
    throw new BadRequestException('Invalid attendance token');
  return { id, phase: phase as AttendancePhase, bucket, signature };
}
export function verifyAttendanceToken(
  token: string,
  secret: string,
  now = Date.now(),
) {
  const parsed = parseAttendanceToken(token);
  const current = Math.floor(now / 60000);
  // Current/previous bucket accepts the minute boundary without accepting future tokens.
  if (parsed.bucket !== current && parsed.bucket !== current - 1)
    throw new BadRequestException('Attendance token expired');
  const expected = signAttendanceToken(
    parsed.id,
    parsed.phase,
    secret,
    parsed.bucket,
  ).split(':')[3];
  if (
    !timingSafeEqual(
      Buffer.from(expected, 'hex'),
      Buffer.from(parsed.signature, 'hex'),
    )
  )
    throw new BadRequestException('Invalid attendance token');
  return parsed;
}
