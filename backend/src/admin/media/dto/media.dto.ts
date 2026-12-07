import { Transform } from 'class-transformer';
import { MediaCategory } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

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
  @IsOptional() @IsEnum(MediaCategory) category?: MediaCategory;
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
