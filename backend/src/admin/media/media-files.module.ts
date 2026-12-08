import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MediaStorageModule } from '../../media-storage/media-storage.module';
import { MediaFilesService } from './media-files.service';

@Module({
  imports: [ConfigModule, MediaStorageModule],
  providers: [MediaFilesService],
  exports: [MediaFilesService],
})
export class MediaFilesModule {}
