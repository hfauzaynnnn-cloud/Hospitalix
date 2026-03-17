import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { InvoicesService } from './invoices.service';
import { InvoicesController } from './invoices.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [InvoicesService],
  controllers: [InvoicesController],
})
export class InvoicesModule {}

