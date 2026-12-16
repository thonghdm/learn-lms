import { ReportQueryDto } from '../admin/overview/overview.dto';
import { IsIn, IsOptional } from 'class-validator';

/** Shared query for all `/team-center/reports/*` endpoints (`orgUnitId`, `courseId`, `search`, paging, `minViews`). */
export class TeamReportQueryDto extends ReportQueryDto {
  @IsOptional() @IsIn(['vi', 'en', 'zh-TW']) locale?: 'vi' | 'en' | 'zh-TW';
}

export interface TeamRequest {
  user: { id: string };
  managedOrgUnitIds: string[];
}
