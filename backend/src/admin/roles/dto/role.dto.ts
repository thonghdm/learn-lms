import {
  ValidateIf,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsString,
  Min,
} from 'class-validator';
export class CreateRoleDto {
  @IsString() @IsNotEmpty() code: string;
  @IsObject() nameI18n: Record<string, string>;
  @IsInt() @Min(2) level: number;
  @IsObject() permissions: Record<string, Record<string, boolean>>;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isSystemAdmin?: boolean;
}
export class UpdateRoleDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  code?: string;
  @ValidateIf((_, value) => value !== undefined) @IsObject() nameI18n?: Record<
    string,
    string
  >;
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(2)
  level?: number;
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  permissions?: Record<string, Record<string, boolean>>;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isSystemAdmin?: boolean;
}
export class ReorderRolesDto {
  @IsArray() @ArrayUnique() @IsString({ each: true }) orderedIds: string[];
}
