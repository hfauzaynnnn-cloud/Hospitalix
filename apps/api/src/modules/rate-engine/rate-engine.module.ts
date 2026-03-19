import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { PricingEngineService } from './pricing-engine.service';
import { RateManagementService } from './rate-management.service';
import { RateEngineController } from './rate-engine.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [PricingEngineService, RateManagementService],
  controllers: [RateEngineController],
  exports: [PricingEngineService, RateManagementService],
})
export class RateEngineModule {}
