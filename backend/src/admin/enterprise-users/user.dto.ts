import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
export class UsersQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() orgUnitId?: string;
  @IsOptional() @IsIn(['ALL', 'ACTIVE', 'SUSPENDED']) status?:
    'ALL' | 'ACTIVE' | 'SUSPENDED';
  @IsOptional() @IsIn(['ALL', 'vi', 'zh-TW', 'en']) contentLanguage?: string;
  @IsOptional() @IsIn(['true', 'false']) paginated?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
export class UserStatusDto {
  @IsBoolean() active: boolean;
}
