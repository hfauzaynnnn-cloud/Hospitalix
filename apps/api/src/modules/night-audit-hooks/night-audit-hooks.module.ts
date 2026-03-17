import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { FoliosModule } from '../folios/folios.module';
import { NightAuditHooksService } from './night-audit-hooks.service';

@Module({
  imports: [PrismaModule, AuditModule, FoliosModule],
  providers: [NightAuditHooksService],
  exports: [NightAuditHooksService],
})
export class NightAuditHooksModule {}

