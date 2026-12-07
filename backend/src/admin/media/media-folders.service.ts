import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Db, RbacService } from '../../rbac/rbac.service';
import { CreateFolderDto, UpdateFolderDto } from './dto/media.dto';

@Injectable()
export class MediaFoldersService {
  constructor(private readonly rbac: RbacService) {}
  async get(db: Db, id: string) {
    const folder = await db.mediaFolder.findUnique({ where: { id } });
    if (!folder) throw new NotFoundException('Folder not found');
    return folder;
  }
  private async ancestry(db: Db, parentId?: string | null, id?: string) {
    const seen = new Set<string>();
    let cursor = parentId;
    while (cursor) {
      if (cursor === id || seen.has(cursor))
        throw new BadRequestException('Circular folder ancestry');
      seen.add(cursor);
      cursor = (await this.get(db, cursor)).parentId;
    }
  }
  create(dto: CreateFolderDto) {
    return this.rbac.mutate(async (db) => {
      await this.ancestry(db, dto.parentId);
      return db.mediaFolder.create({
        data: { name: dto.name, parentId: dto.parentId ?? null },
      });
    });
  }
  update(id: string, dto: UpdateFolderDto) {
    return this.rbac.mutate(async (db) => {
      const folder = await this.get(db, id);
      if (folder.isLocked)
        throw new ForbiddenException('System folders are locked');
      await this.ancestry(db, dto.parentId, id);
      return db.mediaFolder.update({ where: { id }, data: dto });
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      const folder = await this.get(db, id);
      if (
        folder.isLocked ||
        (await db.mediaFolder.count({ where: { parentId: id } })) ||
        (await db.mediaAsset.count({ where: { folderId: id } }))
      )
        throw new ConflictException('Folder is locked or not empty');
      await db.mediaFolder.delete({ where: { id } });
      return { deleted: true, id };
    });
  }
}
