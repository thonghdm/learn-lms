import { Module } from '@nestjs/common';
import { CourseProgressBatchService } from './course-progress-batch.service';
import { ReportDataService } from './report-data.service';
import { UnitTreeReportService } from './unit-tree-report.service';

@Module({
  providers: [
    ReportDataService,
    CourseProgressBatchService,
    UnitTreeReportService,
  ],
  exports: [ReportDataService, CourseProgressBatchService, UnitTreeReportService],
})
export class AdminOverviewModule {}
