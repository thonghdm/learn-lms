import { RbacService } from '../rbac/rbac.service';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditController } from './audit.controller';
import { AuditInterceptor } from './audit.interceptor';
import { AuditService } from './audit.service';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [AuditController],
  providers: [AuditService, AuditInterceptor, RbacService, PermissionsGuard],
  exports: [AuditService, AuditInterceptor],
})
export class AuditModule {}
