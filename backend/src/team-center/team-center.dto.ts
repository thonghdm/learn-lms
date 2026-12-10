import { ReportQueryDto } from '../admin/overview/overview.dto';
import { IsOptional, IsString } from 'class-validator';

/** Shared query for all `/team-center/reports/*` endpoints (`orgUnitId`, `courseId`, `search`, paging, `minViews`). */
export class TeamReportQueryDto extends ReportQueryDto {}

/** Query for the hierarchical units report (no paging). */
export class TeamUnitsQueryDto {
  @IsOptional() @IsString() orgUnitId?: string;
  @IsOptional() @IsString() courseId?: string;
  @IsOptional() @IsString() search?: string;
}

export interface TeamRequest {
  user: { id: string };
  managedOrgUnitIds: string[];
  managedRootUnits: unknown[];
}
