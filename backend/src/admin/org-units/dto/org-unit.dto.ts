import { Type } from 'class-transformer';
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
  @IsString() @IsNotEmpty() fullName: string;
  @IsString() @MinLength(1) @MaxLength(100) username: string;
  @IsString() jobTitle: string;
  @IsOptional() @IsEmail() email?: string;
  @IsString() @MinLength(8) @MaxLength(72) password: string;
}
export class UpdateOrgUnitDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  code?: string;
  @ValidateIf((_, value) => value !== undefined) @IsObject() nameI18n?: Record<
    string,
    string
  >;
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['DEPARTMENT', 'BRANCH'])
  type?: 'DEPARTMENT' | 'BRANCH';
  @IsOptional() @IsString() parentId?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() active?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsInt() sortOrder?: number;
  @IsOptional() @IsString() managerUserId?: string;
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
