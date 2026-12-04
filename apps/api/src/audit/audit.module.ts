import { Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { AuditAnchorService } from './audit-anchor.service';
import { AuditController } from './audit.controller';

@Module({
  controllers: [AuditController],
  providers: [AuditService, AuditAnchorService],
  exports: [AuditService, AuditAnchorService],
})
export class AuditModule {}
