import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { TaxEngineService } from './tax-engine.service';
import { TaxManagementService } from './tax-management.service';
import { FiscalComplianceService } from './fiscal-compliance.service';
import { TaxEngineController } from './tax-engine.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [TaxEngineService, TaxManagementService, FiscalComplianceService],
  controllers: [TaxEngineController],
  exports: [TaxEngineService, TaxManagementService, FiscalComplianceService],
})
export class TaxEngineModule {}
