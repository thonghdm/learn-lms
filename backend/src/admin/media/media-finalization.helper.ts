import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { MediaCategory } from '@prisma/client';
import type { Db } from '../../rbac/rbac.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ASSET_URL_REGEX =
  /\/media\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

export function collectMediaAssetIds(inputs: {
  ids?: (string | null | undefined)[];
  texts?: (string | null | undefined)[];
}): string[] {
  const found = new Set<string>();
  for (const id of inputs.ids ?? []) {
    if (typeof id === 'string' && UUID_REGEX.test(id.trim())) {
      found.add(id.trim().toLowerCase());
    }
  }
  for (const text of inputs.texts ?? []) {
    if (typeof text !== 'string' || !text) continue;
    for (const match of text.matchAll(ASSET_URL_REGEX)) {
      found.add(match[1].toLowerCase());
    }
  }
  return [...found].sort();
}

export async function finalizeTemporaryMediaAssets(
  db: Db,
  actorId: string,
  inputs: {
    ids?: (string | null | undefined)[];
    texts?: (string | null | undefined)[];
  },
): Promise<void> {
  const assetIds = collectMediaAssetIds(inputs);
  if (!assetIds.length) return;

  const rows = await db.$queryRaw<
    {
      id: string;
      createdById: string | null;
      scheduledDeleteAt: Date | null;
      category: MediaCategory;
    }[]
  >`
    SELECT id, "createdById", "scheduledDeleteAt", category
    FROM "MediaAsset"
    WHERE id = ANY(${assetIds}::text[])
    ORDER BY id
    FOR UPDATE
  `;

  const toFinalize: string[] = [];
  for (const row of rows) {
    if (row.scheduledDeleteAt === null) continue;
    if (row.category !== MediaCategory.MEDIA) {
      throw new BadRequestException('Invalid media category');
    }
    if (row.createdById !== actorId) {
      throw new ForbiddenException(
        'Cannot claim another user temporary upload',
      );
    }
    toFinalize.push(row.id);
  }

  if (toFinalize.length > 0) {
    await db.mediaAsset.updateMany({
      where: { id: { in: toFinalize } },
      data: { scheduledDeleteAt: null },
    });
  }
}
