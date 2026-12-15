import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MediaStorageService } from './media-storage.service';
import { StorageKeyFactory } from './storage-key.factory';

@Module({
  imports: [ConfigModule],
  providers: [StorageKeyFactory, MediaStorageService],
  exports: [StorageKeyFactory, MediaStorageService],
})
export class MediaStorageModule {}
