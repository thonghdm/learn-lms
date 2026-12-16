import { Transform } from 'class-transformer';
import { MediaCategory } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const UPLOADABLE_MEDIA_CATEGORIES = [
  MediaCategory.MEDIA,
  MediaCategory.EXPORT,
] as const;

export const MEDIA_UPLOAD_PURPOSES = [
  'LIBRARY_IMAGE',
  'LIBRARY_VIDEO',
  'LIBRARY_DOCUMENT',
  'COURSE_COVER',
  'LESSON_VIDEO',
  'LESSON_IMAGE',
  'LESSON_ATTACHMENT',
  'PROGRAM_COVER',
  'CERTIFICATE_TEMPLATE',
  'USER_AVATAR',
  'SITE_LOGO',
  'SITE_BANNER',
  'TEMPORARY',
] as const;

export type MediaUploadPurpose = (typeof MEDIA_UPLOAD_PURPOSES)[number];

export class MediaQueryDto {
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  folderId?: string;
  @IsOptional() @IsString() @MaxLength(200) search?: string;
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === 'ALL' ? undefined : value,
  )
  @IsEnum(MediaCategory)
  category?: MediaCategory;
}
export class CreateFolderDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().normalize('NFKC') : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;
  @IsOptional() @IsUUID() parentId?: string | null;
}
export class UpdateFolderDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().normalize('NFKC') : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;
  @IsOptional() @IsUUID() parentId?: string | null;
}
export class UploadMediaDto {
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  folderId?: string;
  @IsOptional()
  @IsIn(UPLOADABLE_MEDIA_CATEGORIES)
  category?: MediaCategory;
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsIn(MEDIA_UPLOAD_PURPOSES)
  purpose?: MediaUploadPurpose;
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  courseId?: string;
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  lessonId?: string;
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  programId?: string;
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  userId?: string;
}
export class StorageInventoryQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  includeRemote?: 'true' | 'false';
}
export class TransferAssetsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  assetIds: string[];
  @ValidateIf((_, value) => value !== null) @IsUUID() targetFolderId:
    string | null;
}
