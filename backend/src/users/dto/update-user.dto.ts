import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ArrayUnique,
  ValidateIf,
} from 'class-validator';

export class UpdateUserDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  username?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  lastName?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['student', 'instructor', 'admin'])
  role?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;
  @IsOptional() @IsString() @MaxLength(100) employeeCode?: string;
  @IsOptional() @IsString() @MaxLength(200) jobTitle?: string;
  @IsOptional() @IsString() @MaxLength(50) phone?: string;
  @IsOptional() @IsDateString() hireDate?: string;
  @IsOptional() @IsDateString() birthDate?: string;
  @IsOptional() @IsDateString() leaveDate?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['ALL', 'vi', 'zh-TW', 'en'])
  contentLanguage?: string;
  @IsOptional()
  @IsIn([
    'INTJ',
    'INTP',
    'ENTJ',
    'ENTP',
    'INFJ',
    'INFP',
    'ENFJ',
    'ENFP',
    'ISTJ',
    'ISFJ',
    'ESTJ',
    'ESFJ',
    'ISTP',
    'ISFP',
    'ESTP',
    'ESFP',
  ])
  mbtiType?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  canAccessConsole?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MaxLength(10000) notes?: string;
  @IsOptional() @IsString() orgUnitId?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  roleIds?: string[];
}
