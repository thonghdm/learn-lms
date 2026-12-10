import { ReportQueryDto } from '../admin/overview/overview.dto';
import { IsIn, IsOptional, IsString } from 'class-validator';

/** Shared query for all `/team-center/reports/*` endpoints (`orgUnitId`, `courseId`, `search`, paging, `minViews`). */
export class TeamReportQueryDto extends ReportQueryDto {
  @IsOptional() @IsIn(['vi', 'en', 'zh-TW']) locale?: 'vi' | 'en' | 'zh-TW';
}

/** Query for the hierarchical units report (no paging). */
export class TeamUnitsQueryDto {
  @IsOptional() @IsString() orgUnitId?: string;
  @IsOptional() @IsString() courseId?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['vi', 'en', 'zh-TW']) locale?: 'vi' | 'en' | 'zh-TW';
}

export interface TeamRequest {
  user: { id: string };
  managedOrgUnitIds: string[];
  managedRootUnits: unknown[];
}
