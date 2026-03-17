import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { FrontDeskService } from './frontdesk.service';
import { FrontDeskController } from './frontdesk.controller';

@Module({
  imports: [PrismaModule],
  providers: [FrontDeskService],
  controllers: [FrontDeskController],
})
export class FrontDeskModule {}

