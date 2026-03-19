import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { FoliosService } from './folios.service';
import { AdvancedFolioService } from './advanced-folio.service';
import { FoliosController } from './folios.controller';
import { AdvancedFolioController } from './advanced-folio.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [FoliosService, AdvancedFolioService],
  controllers: [FoliosController, AdvancedFolioController],
  exports: [FoliosService, AdvancedFolioService],
})
export class FoliosModule {}

