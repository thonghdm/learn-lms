import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { createHash } from 'crypto';
import { lockTransactionKey } from '../prisma/transaction-lock';

type Db = PrismaClient | Prisma.TransactionClient;

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export type IdempotencyTarget = {
  scope: string;
  actorId: string;
  resourceId: string;
  idempotencyKey: string;
  payloadHash: string;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined) sorted[key] = canonicalize(entry);
    }
    return sorted;
  }
  return value;
}

export function extractIdempotencyKey(
  headerValue?: string | string[],
  bodyValue?: string,
): string | undefined {
  const fromHeader = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const raw = fromHeader ?? bodyValue;
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) {
    throw new BadRequestException('Invalid Idempotency-Key');
  }
  return trimmed;
}

export function hashIdempotencyPayload(payload: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(payload)))
    .digest('hex');
}

export async function lookupIdempotencyHit(
  db: Db,
  target: IdempotencyTarget,
): Promise<{ hit: true; response: Prisma.JsonValue } | { hit: false }> {
  const existing = await db.operationIdempotency.findUnique({
    where: {
      scope_actorId_resourceId_idempotencyKey: {
        scope: target.scope,
        actorId: target.actorId,
        resourceId: target.resourceId,
        idempotencyKey: target.idempotencyKey,
      },
    },
    select: {
      payloadHash: true,
      responseJson: true,
      expiresAt: true,
    },
  });
  if (!existing || existing.expiresAt <= new Date()) {
    return { hit: false };
  }
  if (existing.payloadHash !== target.payloadHash) {
    throw new ConflictException('Idempotency key reused with a different payload');
  }
  return { hit: true, response: existing.responseJson };
}

export async function claimIdempotencyInTx(
  tx: Prisma.TransactionClient,
  target: IdempotencyTarget,
): Promise<{ hit: true; response: Prisma.JsonValue } | { hit: false }> {
  await lockTransactionKey(
    tx,
    `idem:${target.scope}`,
    target.actorId,
    target.resourceId,
    target.idempotencyKey,
  );
  const now = new Date();
  await tx.operationIdempotency.deleteMany({
    where: {
      scope: target.scope,
      actorId: target.actorId,
      resourceId: target.resourceId,
      idempotencyKey: target.idempotencyKey,
      expiresAt: { lte: now },
    },
  });
  return lookupIdempotencyHit(tx, target);
}

export async function storeIdempotencyInTx(
  tx: Prisma.TransactionClient,
  target: IdempotencyTarget & {
    statusCode: number;
    responseJson: Prisma.InputJsonValue;
    ttlMs?: number;
  },
) {
  await tx.operationIdempotency.create({
    data: {
      scope: target.scope,
      actorId: target.actorId,
      resourceId: target.resourceId,
      idempotencyKey: target.idempotencyKey,
      payloadHash: target.payloadHash,
      statusCode: target.statusCode,
      responseJson: target.responseJson,
      expiresAt: new Date(Date.now() + (target.ttlMs ?? DEFAULT_TTL_MS)),
    },
  });
}
