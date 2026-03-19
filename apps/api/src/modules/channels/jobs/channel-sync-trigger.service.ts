import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ChannelJobProducer } from './channel-job.producer';
import { AriPushJobPayload } from './channel-job.types';

/**
 * Listens for rate/availability/restriction changes and enqueues
 * ARI push jobs for all active channels on the affected property.
 *
 * This service is called from the rates, availability, and restrictions
 * service layers after mutations. It queries all ACTIVE channels for the
 * property that have pushAri-enabled mappings, then enqueues jobs.
 */
@Injectable()
export class ChannelSyncTriggerService {
  private readonly logger = new Logger(ChannelSyncTriggerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobProducer: ChannelJobProducer,
  ) {}

  /**
   * Called after a rate, availability, or restriction change.
   * Enqueues ARI push jobs for every active channel on the property.
   */
  async onAriDataChanged(params: {
    propertyId: string;
    trigger: AriPushJobPayload['trigger'];
    startDate: string;
    endDate: string;
  }): Promise<string[]> {
    const activeChannels = await this.prisma.channel.findMany({
      where: {
        propertyId: params.propertyId,
        status: 'ACTIVE',
      },
      select: { id: true, channelCode: true },
    });

    if (activeChannels.length === 0) {
      return [];
    }

    const syncLogIds: string[] = [];

    for (const channel of activeChannels) {
      try {
        const syncLogId = await this.jobProducer.enqueueAriPush({
          channelId: channel.id,
          propertyId: params.propertyId,
          channelCode: channel.channelCode,
          startDate: params.startDate,
          endDate: params.endDate,
          trigger: params.trigger,
        });
        syncLogIds.push(syncLogId);
      } catch (err: any) {
        this.logger.error(
          `Failed to enqueue ARI push for channel ${channel.id}: ${err.message}`,
        );
      }
    }

    this.logger.log(
      `Triggered ${syncLogIds.length} ARI push jobs for property ${params.propertyId} (${params.trigger})`,
    );

    return syncLogIds;
  }
}
