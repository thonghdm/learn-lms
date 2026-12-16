import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { MediaService } from './media.service';
import { MediaFoldersService } from './media-folders.service';
import { StorageInventoryService } from './storage-inventory.service';
import {
  CreateFolderDto,
  MediaQueryDto,
  StorageInventoryQueryDto,
  TransferAssetsDto,
  UpdateFolderDto,
  UploadMediaDto,
} from './dto/media.dto';
import { MAX_MEDIA_BYTES } from './media-file-policy';
import type { StorageFile } from '../../media-storage/media-storage.service';

@Controller('admin/media')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MediaController {
  constructor(
    private readonly service: MediaService,
    private readonly folders: MediaFoldersService,
    private readonly inventory: StorageInventoryService,
  ) {}
  @Get('storage/inventory')
  @RequirePermission('media', 'view')
  async storageInventory(
    @Query() query: StorageInventoryQueryDto,
    @Req() req: { user: { id: string } },
  ) {
    await this.service.assertSystemAdmin(req.user.id);
    return this.inventory.generateReport({
      includeRemote: query.includeRemote === 'true',
    });
  }
  @Get() @RequirePermission('media', 'view') list(
    @Query() query: MediaQueryDto,
  ) {
    return this.service.list(query);
  }
  @Post('folders') @RequirePermission('media', 'create') createFolder(
    @Body() dto: CreateFolderDto,
  ) {
    return this.folders.create(dto);
  }
  @Patch('folders/:id') @RequirePermission('media', 'update') updateFolder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFolderDto,
  ) {
    return this.folders.update(id, dto);
  }
  @Delete('folders/:id') @RequirePermission('media', 'delete') removeFolder(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.folders.remove(id);
  }
  @Post('upload')
  @RequirePermission('media', 'create')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_MEDIA_BYTES, files: 1, fields: 10 },
    }),
  )
  upload(
    @UploadedFile() file: StorageFile,
    @Body() dto: UploadMediaDto,
    @Req() req,
  ) {
    return this.service.upload(file, dto, req.user.id);
  }
  @Post('assets/move') @RequirePermission('media', 'update') move(
    @Body() dto: TransferAssetsDto,
  ) {
    return this.service.move(dto);
  }
  @Post('assets/copy') @RequirePermission('media', 'create') copy(
    @Body() dto: TransferAssetsDto,
    @Req() req,
  ) {
    return this.service.copy(dto, req.user.id);
  }
  @Delete('assets/:id') @RequirePermission('media', 'delete') removeAsset(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(id);
  }
}
