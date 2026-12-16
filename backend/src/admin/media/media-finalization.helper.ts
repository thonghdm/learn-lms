import {
  BadRequestException,
  ConflictException,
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
  actorId: string | undefined,
  inputs: {
    ids?: (string | null | undefined)[];
    texts?: (string | null | undefined)[];
  },
  options?: { courseId?: string | null },
): Promise<void> {
  const assetIds = collectMediaAssetIds(inputs);
  if (!assetIds.length) return;

  const rows = await db.$queryRaw<
    {
      id: string;
      createdById: string | null;
      scheduledDeleteAt: Date | null;
      category: MediaCategory;
      ownerCourseId: string | null;
    }[]
  >`
    SELECT id, "createdById", "scheduledDeleteAt", category, "ownerCourseId"
    FROM "MediaAsset"
    WHERE id = ANY(${assetIds}::text[])
    ORDER BY id
    FOR UPDATE
  `;

  if (rows.length !== assetIds.length) {
    throw new ConflictException(
      'One or more referenced media assets are no longer available',
    );
  }

  const toFinalize: string[] = [];
  for (const row of rows) {
    if (row.category !== MediaCategory.MEDIA) {
      throw new BadRequestException('Invalid media category');
    }
    if (
      options?.courseId !== undefined &&
      row.ownerCourseId !== null &&
      row.ownerCourseId !== options.courseId
    ) {
      throw new BadRequestException('Media asset belongs to another course');
    }
    if (row.scheduledDeleteAt === null) continue;
    if (!actorId || row.createdById !== actorId) {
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
