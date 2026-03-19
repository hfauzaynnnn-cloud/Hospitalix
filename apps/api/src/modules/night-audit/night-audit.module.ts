import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { FoliosModule } from '../folios/folios.module';
import { BusinessDateService } from './business-date.service';
import { NightAuditValidationService } from './night-audit-validation.service';
import { NightAuditPostingService } from './night-audit-posting.service';
import { NightAuditReconciliationService } from './night-audit-reconciliation.service';
import { NightAuditService } from './night-audit.service';
import { NightAuditController } from './night-audit.controller';

@Module({
  imports: [PrismaModule, AuditModule, FoliosModule],
  providers: [
    BusinessDateService,
    NightAuditValidationService,
    NightAuditPostingService,
    NightAuditReconciliationService,
    NightAuditService,
  ],
  controllers: [NightAuditController],
  exports: [
    NightAuditService,
    BusinessDateService,
    NightAuditPostingService,
    NightAuditReconciliationService,
  ],
})
export class NightAuditModule {}
