import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AvailabilityModule } from '../availability/availability.module';
import { RatesModule } from '../rates/rates.module';
import { RestrictionsModule } from '../restrictions/restrictions.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { ChannelsService } from './channels.service';
import { AriPushService } from './ari-push.service';
import { BookingImportService } from './booking-import.service';
import { BookingComClient } from './clients/booking-com.client';
import { BookingComAdapter } from './adapters/booking-com.adapter';
import { ExpediaClient } from './clients/expedia.client';
import { ExpediaAdapter } from './adapters/expedia.adapter';
import { AgodaClient } from './clients/agoda.client';
import { AgodaAdapter } from './adapters/agoda.adapter';
import { AirbnbClient } from './clients/airbnb.client';
import { AirbnbAdapter } from './adapters/airbnb.adapter';
import { ChannelAdapterRegistry } from './adapters/channel-adapter.registry';
import { ChannelJobConsumer } from './jobs/channel-job.consumer';
import { ChannelAdminService } from './channel-admin.service';
import { ChannelReconciliationService } from './channel-reconciliation.service';
import { ChannelReconciliationController } from './channel-reconciliation.controller';
import { ChannelsController } from './channels.controller';
import { WebhookController } from './webhook.controller';
import { ChannelEventsModule } from './channel-events.module';
import { ChannelSchedulerService } from './jobs/channel-scheduler.service';
import { ChannelSyncService } from './channel-sync.service';
import { ChannelInboundService } from './channel-inbound.service';
import { ChannelConflictService } from './channel-conflict.service';
import { ChannelSyncController } from './channel-sync.controller';
import { FakeAdapter } from './adapters/fake.adapter';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AvailabilityModule,
    RatesModule,
    RestrictionsModule,
    ReservationsModule,
    ChannelEventsModule,
  ],
  providers: [
    ChannelsService,
    AriPushService,
    BookingImportService,
    BookingComClient,
    BookingComAdapter,
    ExpediaClient,
    ExpediaAdapter,
    AgodaClient,
    AgodaAdapter,
    AirbnbClient,
    AirbnbAdapter,
    ChannelAdapterRegistry,
    ChannelJobConsumer,
    ChannelAdminService,
    ChannelReconciliationService,
    ChannelSchedulerService,
    ChannelSyncService,
    ChannelInboundService,
    ChannelConflictService,
    FakeAdapter,
  ],
  controllers: [
    ChannelsController,
    ChannelSyncController,
    WebhookController,
    ChannelReconciliationController,
  ],
  exports: [
    ChannelsService,
    AriPushService,
    BookingImportService,
    BookingComClient,
    BookingComAdapter,
    ExpediaClient,
    ExpediaAdapter,
    AgodaClient,
    AgodaAdapter,
    AirbnbClient,
    AirbnbAdapter,
    ChannelAdapterRegistry,
    ChannelJobConsumer,
    ChannelAdminService,
    ChannelReconciliationService,
    ChannelSchedulerService,
    ChannelSyncService,
    ChannelInboundService,
    ChannelConflictService,
    FakeAdapter,
  ],
})
export class ChannelsModule {}
