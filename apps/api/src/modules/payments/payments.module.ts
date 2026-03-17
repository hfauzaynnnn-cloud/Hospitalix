import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { FoliosModule } from '../folios/folios.module';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';

@Module({
  imports: [PrismaModule, AuditModule, FoliosModule],
  providers: [PaymentsService],
  controllers: [PaymentsController],
})
export class PaymentsModule {}

