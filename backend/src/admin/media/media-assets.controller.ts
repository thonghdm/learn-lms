import { OptionalJwtAuthGuard } from '../../auth/optional-jwt-auth.guard';
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { MediaService } from './media.service';
import { MediaFilesService } from './media-files.service';
import { inlineMedia, safeFilename } from './media-file-policy';

@Controller('media/assets')
export class MediaAssetsController {
  constructor(
    private readonly media: MediaService,
    private readonly files: MediaFilesService,
  ) {}
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  async serve(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user?: { id: string } | null },
    @Res() response: Response,
  ) {
    const asset = await this.media.forViewer(id, req.user?.id);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (asset.storageDriver === 'b2') {
      const { url } = await this.files.signedUrl(asset.storageKey);
      response.redirect(302, url);
      return;
    }
    const path = await this.files.localFile(asset.storageKey);
    response.setHeader('Content-Type', asset.mimeType);
    response.setHeader(
      'Content-Disposition',
      `${inlineMedia(asset.mimeType) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(safeFilename(asset.originalName))}`,
    );
    response.setHeader(
      'Content-Security-Policy',
      asset.mimeType === 'application/pdf'
        ? "default-src 'none'"
        : "sandbox; default-src 'none'",
    );
    response.sendFile(path, (error) => {
      if (!error) return;
      if (!response.headersSent)
        response.sendStatus(error['code'] === 'ENOENT' ? 404 : 500);
      else response.destroy(error);
    });
  }
}
