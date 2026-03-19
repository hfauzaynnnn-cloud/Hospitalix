import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { CashierService } from './cashier.service';
import { CashierController } from './cashier.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [CashierService],
  controllers: [CashierController],
  exports: [CashierService],
})
export class CashierModule {}

