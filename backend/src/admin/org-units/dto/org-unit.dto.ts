import { Transform, Type } from 'class-transformer';
import {
  ValidateIf,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
export class ManagerAccountDto {
  @IsString() @IsNotEmpty() @MaxLength(120) fullName: string;
  @IsString() @MinLength(1) @MaxLength(100) username: string;
  @IsString() @MaxLength(120) jobTitle: string;
  @IsOptional() @IsEmail() email?: string;
  @IsString() @MinLength(8) @MaxLength(72) password: string;
}
export class UpdateOrgUnitDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  code?: string;
  @ValidateIf((_, value) => value !== undefined) @IsObject() nameI18n?: Record<
    string,
    string
  >;
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['DEPARTMENT', 'BRANCH'])
  type?: 'DEPARTMENT' | 'BRANCH';
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  parentId?: string | null;
  @IsOptional() @IsString() @MaxLength(255) address?: string;
  @IsOptional() @IsString() @MaxLength(50) phone?: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() active?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsInt() sortOrder?: number;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  managerUserId?: string | null;
}
export class CreateOrgUnitDto extends UpdateOrgUnitDto {
  @ValidateIf((_, value) => value !== undefined)
  @ValidateNested()
  @Type(() => ManagerAccountDto)
  managerAccount?: ManagerAccountDto;
}
export class ReorderOrgUnitDto {
  @IsIn(['up', 'down']) direction: 'up' | 'down';
}
