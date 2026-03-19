import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { GuestsModule } from '../guests/guests.module';
import { AvailabilityModule } from '../availability/availability.module';
import { RatesModule } from '../rates/rates.module';
import { RestrictionsModule } from '../restrictions/restrictions.module';
import { ChannelEventsModule } from '../channels/channel-events.module';
import { HousekeepingModule } from '../housekeeping/housekeeping.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReservationsService } from './reservations.service';
import { ReservationsController } from './reservations.controller';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    GuestsModule,
    AvailabilityModule,
    RatesModule,
    RestrictionsModule,
    HousekeepingModule,
    NotificationsModule,
  ],
  providers: [ReservationsService],
  controllers: [ReservationsController],
  exports: [ReservationsService],
})
export class ReservationsModule {}

