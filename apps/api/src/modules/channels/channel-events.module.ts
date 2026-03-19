import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { QueueModule } from '../queue/queue.module';
import { ChannelJobProducer } from './jobs/channel-job.producer';
import { ChannelSyncTriggerService } from './jobs/channel-sync-trigger.service';
import { AriDebounceService } from './jobs/ari-debounce.service';

/**
 * ChannelEventsModule
 *
 * Provides the ARI event infrastructure that rates, restrictions, and reservations
 * modules need to fire ARI pushes. Kept intentionally thin so that downstream modules
 * can import it without pulling in the full ChannelsModule and creating circular
 * dependency cycles.
 *
 * Dependency graph:
 *   ChannelEventsModule ← RatesModule
 *   ChannelEventsModule ← RestrictionsModule
 *   ChannelEventsModule ← ReservationsModule
 *   ChannelEventsModule ← ChannelsModule  (ChannelsModule re-uses exports from here)
 */
@Module({
  imports: [PrismaModule, QueueModule],
  providers: [ChannelJobProducer, ChannelSyncTriggerService, AriDebounceService],
  exports: [ChannelJobProducer, ChannelSyncTriggerService, AriDebounceService],
})
export class ChannelEventsModule {}
