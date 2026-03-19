import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ChannelJobProducer } from './jobs/channel-job.producer';
import { CHANNEL_JOB_NAMES } from './jobs/channel-job.types';
import { BookingImportService } from './booking-import.service';
import { ChannelAdapterRegistry } from './adapters/channel-adapter.registry';
import { AvailabilityService } from '../availability/availability.service';
import { ChannelsService } from './channels.service';
import { ReconciliationSummary, ReplayResult } from './dto/channel-reconciliation.dto';

export interface DriftItem {
  externalRoomId: string;
  roomTypeId: string;
  date: string;
  localValue: number;
  lastPushedValue: number | null;
  drift: number;
}

export interface DriftReport {
  channelId: string;
  channelCode: string;
  totalDriftItems: number;
  items: DriftItem[];
  checkedAt: Date;
}

@Injectable()
export class ChannelReconciliationService {
  private readonly logger = new Logger(ChannelReconciliationService.name);
  private readonly STALE_HOURS_THRESHOLD = 24;

  private get channelConflict() {
    return (this.prisma as any).channelConflict;
  }

  private get channelEvent() {
    return (this.prisma as any).channelEvent;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobProducer: ChannelJobProducer,
    private readonly bookingImport: BookingImportService,
    private readonly adapterRegistry: ChannelAdapterRegistry,
    private readonly availability: AvailabilityService,
    private readonly channels: ChannelsService,
  ) {}

  async getHealthSummary(propertyId: string, channelId: string): Promise<ReconciliationSummary> {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });

    if (!channel) {
      throw new NotFoundException(`Channel not found for property ${propertyId}`);
    }

    // 1. Stale ARI Sync
    const lastSyncAt = channel.lastSyncAt;
    let hoursSinceLastSync: number | null = null;
    let isStale = true;

    if (lastSyncAt) {
      const msDiff = Date.now() - lastSyncAt.getTime();
      hoursSinceLastSync = Math.floor(msDiff / (1000 * 60 * 60));
      isStale = hoursSinceLastSync > this.STALE_HOURS_THRESHOLD;
    }

    // 2. Failed Sync Logs
    const failedSyncLogsCount = await this.prisma.channelSyncLog.count({
      where: { channelId, status: 'FAILED' },
    });

    // 3. Failed / Missing / Duplicate Bookings
    const failedPayloadsCount = await this.prisma.channelRawPayload.count({
      where: { channelId, status: 'FAILED' },
    });

    const duplicatePayloadsCount = await this.prisma.channelRawPayload.count({
      where: { channelId, status: 'DUPLICATE' },
    });

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const missingBookingsCount = await this.prisma.channelRawPayload.count({
      where: {
        channelId,
        status: { in: ['RECEIVED', 'PROCESSING'] },
        createdAt: { lt: oneHourAgo },
      },
    });

    const unacknowledgedReservationsCount = await this.prisma.reservation.count({
      where: {
        propertyId,
        channelId,
        status: 'tentative',
        source: 'ota',
      },
    });

    // 4. Mapping Gaps
    const unmappedRoomsCount = await this.prisma.roomType.count({
      where: {
        propertyId,
        isActive: true,
        channelMappings: {
          none: { channelId },
        },
      },
    });

    const unmappedRatePlansCount = await this.prisma.ratePlan.count({
      where: {
        propertyId,
        isActive: true,
        isChannelPublishable: true,
        channelMappings: {
          none: { channelId },
        },
      },
    });

    const isHealthy =
      !isStale &&
      failedSyncLogsCount === 0 &&
      failedPayloadsCount === 0 &&
      missingBookingsCount === 0 &&
      unmappedRoomsCount === 0 &&
      unmappedRatePlansCount === 0;

    return {
      channelId,
      staleAriSyncs: {
        isStale,
        lastSyncAt,
        hoursSinceLastSync,
      },
      failedSyncLogsCount,
      failedPayloadsCount,
      duplicatePayloadsCount,
      missingBookingsCount,
      unacknowledgedReservationsCount,
      unmappedRoomsCount,
      unmappedRatePlansCount,
      isHealthy,
    };
  }

  async recoverFailedSyncs(propertyId: string, channelId: string): Promise<ReplayResult> {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });

    if (!channel) {
      throw new NotFoundException(`Channel not found for property ${propertyId}`);
    }

    // Replay FAILED Push Logs
    const failedLogs = await this.prisma.channelSyncLog.findMany({
      where: { channelId, status: 'FAILED', direction: 'PUSH' },
    });

    let syncLogsRequeued = 0;
    for (const log of failedLogs) {
      await this.prisma.channelSyncLog.update({
        where: { id: log.id },
        data: { status: 'PENDING' },
      });

      await this.jobProducer.enqueueAriPush({
        channelId,
        propertyId,
        channelCode: channel.channelCode,
        startDate: new Date().toISOString().split('T')[0],
        endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        trigger: 'manual',
      });

      syncLogsRequeued++;
    }

    // Replay FAILED Webhook Payloads
    const failedPayloads = await this.prisma.channelRawPayload.findMany({
      where: { channelId, status: 'FAILED' },
    });

    let payloadsRequeued = 0;
    for (const p of failedPayloads) {
      await this.prisma.channelRawPayload.update({
        where: { id: p.id },
        data: { status: 'RECEIVED' },
      });

      try {
        const adapter = this.adapterRegistry.resolve(p.channelCode);
        const canonical = adapter ? adapter.parseWebhookPayload(p.rawPayload) : (p.rawPayload as any);
        
        await this.bookingImport.importBooking({
          propertyId,
          channelCode: p.channelCode,
          rawPayload: p.rawPayload,
          canonical,
          actorUserId: 'system',
        });
      } catch (err: any) {
        this.logger.error(`Retry import failed for payload ${p.id}: ${err.message}`);
      }

      payloadsRequeued++;
    }

    this.logger.log(`Recovered ${syncLogsRequeued} sync logs and ${payloadsRequeued} payloads for channel ${channelId}`);

    return {
      syncLogsRequeued,
      payloadsRequeued,
      deadLetterJobsRequeued: 0,
    };
  }

  async recoverDeadLetterJobs(propertyId: string, channelId: string): Promise<ReplayResult> {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });

    if (!channel) {
      throw new NotFoundException(`Channel not found for property ${propertyId}`);
    }

    const deadLetterLogs = await this.prisma.backgroundJobLog.findMany({
      where: {
        status: 'DEAD_LETTER',
        queueName: 'channel-sync',
        jobId: { contains: channelId },
      },
    });

    let deadLetterJobsRequeued = 0;
    for (const log of deadLetterLogs) {
      this.logger.log(`Re-enqueueing dead letter job ${log.jobId} from background_job_logs`);

      await this.prisma.backgroundJobLog.update({
        where: { id: log.id },
        data: { status: 'QUEUED', error: null, attempts: 0 },
      });

      // Instead of manual full queue details reconstruction since we might lack all payload states
      // Let's dispatch a generic full ARI sync to ensure state recovers completely if it was an ARI push.
      if (log.jobName === CHANNEL_JOB_NAMES.ARI_PUSH) {
        const parts = log.jobId.split(':');
        // ari-push:channelId:startDate:endDate:trigger
        const startDate = parts[2] || new Date().toISOString().split('T')[0];
        const endDate = parts[3] || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

        await this.jobProducer.enqueueAriPush({
          channelId,
          propertyId,
          channelCode: channel.channelCode,
          startDate,
          endDate,
          trigger: 'manual',
        });
      } else if (log.jobName === CHANNEL_JOB_NAMES.RESERVATION_ACK) {
        const parts = log.jobId.split(':');
        // res-ack:channelCode:extBookingId
        await this.jobProducer.enqueueReservationAck({
          channelId,
          propertyId,
          channelCode: channel.channelCode,
          externalBookingId: parts[2] || 'unknown_recovered',
          credentials: {},
        });
      } else if (log.jobName === CHANNEL_JOB_NAMES.BOOKING_POLL) {
         await this.jobProducer.enqueueBookingPoll({
           channelId,
           propertyId,
           channelCode: channel.channelCode,
           credentials: {},
           windowStartDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
           windowEndDate: new Date().toISOString()
         });
      }

      deadLetterJobsRequeued++;
    }

    this.logger.log(`Recovered ${deadLetterJobsRequeued} dead-letter jobs for channel ${channelId}`);

    return {
      syncLogsRequeued: 0,
      payloadsRequeued: 0,
      deadLetterJobsRequeued,
    };
  }

  // ── Availability Drift Detection ───────────────────────────

  /**
   * Compares current local availability against the last successfully
   * pushed payload for each mapped room type. Returns items where
   * the local value has drifted from the last-pushed value.
   */
  async detectAvailabilityDrift(
    propertyId: string,
    channelId: string,
    startDate: string,
    endDate: string,
  ): Promise<DriftReport> {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });

    if (!channel) {
      throw new NotFoundException(`Channel not found for property ${propertyId}`);
    }

    const roomMappings = await this.channels.getRoomMappingsByChannel(channelId);

    // Find the last successful PUSH sync log with payload
    const lastSuccessfulSync = await this.prisma.channelSyncLog.findFirst({
      where: {
        channelId,
        direction: 'PUSH',
        status: 'COMPLETED',
        syncType: { in: ['availability', 'full_ari'] },
        payload: { not: { equals: undefined } } as any,
      },
      orderBy: { completedAt: 'desc' },
    });

    // Extract the last-pushed availability data keyed by externalRoomId+date
    const lastPushedMap = new Map<string, number>();
    if (lastSuccessfulSync?.payload) {
      const payload = lastSuccessfulSync.payload as any;
      const items = payload.items ?? payload.inventory?.items ?? [];
      for (const item of items) {
        if (item.externalRoomId && item.dates) {
          for (const d of item.dates) {
            lastPushedMap.set(`${item.externalRoomId}:${d.date}`, d.available ?? d.availability ?? 0);
          }
        }
      }
    }

    const driftItems: DriftItem[] = [];

    for (const rm of roomMappings) {
      if (!rm.pushAri || !rm.isActive) continue;

      try {
        const avail = await this.availability.getAvailability({
          propertyId,
          roomTypeId: rm.roomTypeId,
          startDate,
          endDate,
        });

        for (const a of avail) {
          const key = `${rm.externalRoomId}:${a.date}`;
          const lastPushed = lastPushedMap.get(key) ?? null;
          const localValue = a.available ?? 0;

          if (lastPushed !== null && localValue !== lastPushed) {
            driftItems.push({
              externalRoomId: rm.externalRoomId,
              roomTypeId: rm.roomTypeId,
              date: a.date,
              localValue,
              lastPushedValue: lastPushed,
              drift: localValue - lastPushed,
            });
          }
        }
      } catch (err: any) {
        this.logger.warn(
          `Failed to fetch availability for room ${rm.roomTypeId}: ${err.message}`,
        );
      }
    }

    return {
      channelId,
      channelCode: channel.channelCode,
      totalDriftItems: driftItems.length,
      items: driftItems,
      checkedAt: new Date(),
    };
  }

  // ── Open Conflicts Count ───────────────────────────────────

  async getOpenConflictsCount(propertyId: string, channelId?: string): Promise<number> {
    const where: Record<string, any> = {
      propertyId,
      status: 'OPEN',
    };
    if (channelId) where.channelId = channelId;

    return this.channelConflict.count({ where });
  }

  // ── Enhanced Health Summary ─────────────────────────────────

  async getEnhancedHealthSummary(propertyId: string, channelId: string) {
    const baseSummary = await this.getHealthSummary(propertyId, channelId);

    const [openConflicts, recentEvents] = await Promise.all([
      this.getOpenConflictsCount(propertyId, channelId),
      this.channelEvent.count({
        where: {
          channelId,
          propertyId,
          status: 'failed',
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    return {
      ...baseSummary,
      openConflictsCount: openConflicts,
      recentFailedEventsCount: recentEvents,
      isHealthy:
        baseSummary.isHealthy &&
        openConflicts === 0 &&
        recentEvents === 0,
    };
  }
}
