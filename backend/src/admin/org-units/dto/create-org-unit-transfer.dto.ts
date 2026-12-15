import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateOrgUnitTransferDto {
  @IsString() @IsNotEmpty() userId: string;
  @IsString() @IsNotEmpty() toOrgUnitId: string;

  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate?: string;

  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate?: string;

  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CancelOrgUnitTransferDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
