import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { HousekeepingService } from './housekeeping.service';
import { RoomReadinessService } from './room-readiness.service';
import { MaintenanceService } from './maintenance.service';
import { HousekeepingPlanningService } from './housekeeping-planning.service';
import { LostFoundService } from './lost-found.service';
import {
  HousekeepingController,
  MaintenanceController,
  LostFoundController,
} from './housekeeping.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [
    RoomReadinessService,
    HousekeepingService,
    MaintenanceService,
    HousekeepingPlanningService,
    LostFoundService,
  ],
  controllers: [
    HousekeepingController,
    MaintenanceController,
    LostFoundController,
  ],
  exports: [
    HousekeepingService,
    RoomReadinessService,
    MaintenanceService,
    HousekeepingPlanningService,
    LostFoundService,
  ],
})
export class HousekeepingModule {}
