import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { InventoryEngineService } from './inventory-engine.service';
import { RoomAllocationService } from './room-allocation.service';
import { InventoryManagementService } from './inventory-management.service';
import { InventoryAllocationController } from './inventory-allocation.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [InventoryEngineService, RoomAllocationService, InventoryManagementService],
  controllers: [InventoryAllocationController],
  exports: [InventoryEngineService, RoomAllocationService, InventoryManagementService],
})
export class InventoryAllocationModule {}
