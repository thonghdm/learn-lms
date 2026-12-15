import { Module } from '@nestjs/common';
import { ProgressModule } from '../../progress/progress.module';
import { RbacService } from '../../rbac/rbac.service';
import { CertificatesAdminService } from './certificates-admin.service';

@Module({
  imports: [ProgressModule],
  providers: [CertificatesAdminService, RbacService],
  exports: [CertificatesAdminService],
})
export class CertificatesModule {}
