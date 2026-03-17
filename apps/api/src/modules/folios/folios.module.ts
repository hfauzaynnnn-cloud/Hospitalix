import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { FoliosService } from './folios.service';
import { FoliosController } from './folios.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [FoliosService],
  controllers: [FoliosController],
  exports: [FoliosService],
})
export class FoliosModule {}

