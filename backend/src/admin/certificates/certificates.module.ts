import { Module } from '@nestjs/common';
import { RbacService } from '../../rbac/rbac.service';
import { CertificatesAdminService } from './certificates-admin.service';

@Module({
  providers: [CertificatesAdminService, RbacService],
  exports: [CertificatesAdminService],
})
export class CertificatesModule {}
