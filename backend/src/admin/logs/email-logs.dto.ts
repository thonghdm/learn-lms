import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';
export class EmailLogsQueryDto extends PageQueryDto {
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() kind?: string;
  @IsOptional()
  @IsIn([
    '',
    'ALL',
    'pending',
    'sending',
    'sent',
    'failed',
    'cancelled',
    'disabled',
  ])
  status?: string;
  @IsOptional()
  @IsIn(['', 'ALL', 'delivered', 'bounced', 'complained'])
  deliveryStatus?: string;
  @IsOptional() @IsString() recipient?: string;
}

export class RetryEmailLogDto {
  @IsOptional()
  @IsBoolean()
  acknowledgeDuplicateRisk?: boolean;
}
