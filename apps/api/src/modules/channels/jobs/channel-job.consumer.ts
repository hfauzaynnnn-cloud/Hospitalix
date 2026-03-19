import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { ChannelAdapterRegistry } from '../adapters/channel-adapter.registry';
import { AriPushService } from '../ari-push.service';
import { BookingImportService } from '../booking-import.service';
import {
  CHANNEL_JOB_NAMES,
  CHANNEL_JOB_DEFAULTS,
  AriPushJobPayload,
  BookingPollJobPayload,
  ReservationAckJobPayload,
} from './channel-job.types';

export interface ChannelJob<T = unknown> {
  name: string;
  data: T;
  attemptsMade: number;
  id?: string;
}

export interface ChannelJobResult {
  success: boolean;
  error?: string;
}

/**
 * Processes channel-sync jobs dispatched by BullMQ.
 *
 * In a real BullMQ Worker, the `process()` callback delegates to
 * `handleJob()`. This service is designed to be testable independently
 * of BullMQ runtime — the Worker wiring is minimal glue.
 */
@Injectable()
export class ChannelJobConsumer implements OnModuleDestroy {
  private readonly logger = new Logger(ChannelJobConsumer.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adapterRegistry: ChannelAdapterRegistry,
    private readonly ariPush: AriPushService,
    private readonly bookingImport: BookingImportService,
  ) {}

  onModuleDestroy() {
    // Graceful shutdown hook — would close BullMQ worker here in production
  }

  /**
   * Main job dispatcher — routes by job name.
   */
  async handleJob(job: ChannelJob): Promise<ChannelJobResult> {
    switch (job.name) {
      case CHANNEL_JOB_NAMES.ARI_PUSH:
        return this.handleAriPush(job as ChannelJob<AriPushJobPayload>);
      case CHANNEL_JOB_NAMES.BOOKING_POLL:
        return this.handleBookingPoll(job as ChannelJob<BookingPollJobPayload>);
      case CHANNEL_JOB_NAMES.RESERVATION_ACK:
        return this.handleReservationAck(job as ChannelJob<ReservationAckJobPayload>);
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
        return { success: false, error: `Unknown job: ${job.name}` };
    }
  }

  // ── ARI Push ──────────────────────────────────────────────

  private async handleAriPush(job: ChannelJob<AriPushJobPayload>): Promise<ChannelJobResult> {
    const { data } = job;
    const syncLogId = data.syncLogId;

    await this.updateSyncLog(syncLogId, {
      status: 'PROCESSING',
      startedAt: new Date(),
      attempts: job.attemptsMade + 1,
    });

    try {
      const result = await this.ariPush.pushAriToChannel({
        channelId: data.channelId,
        propertyId: data.propertyId,
        channelCode: data.channelCode,
        startDate: data.startDate,
        endDate: data.endDate,
        actorUserId: 'system',
      });

      const allSuccess =
        result.availability.success &&
        result.rates.success &&
        result.restrictions.success;

      if (allSuccess) {
        await this.updateSyncLog(syncLogId, {
          status: 'COMPLETED',
          completedAt: new Date(),
          responseData: result as any,
        });

        await this.audit.recordEvent({
          actorId: 'system',
          propertyId: data.propertyId,
          action: 'CHANNEL_JOB_ARI_PUSH_COMPLETED',
          entityType: 'channel_sync_log',
          entityId: syncLogId ?? data.channelId,
          beforeState: null,
          afterState: { trigger: data.trigger, result },
          ipAddress: null,
        });

        return { success: true };
      }

      // Partial failure — let retry mechanism handle it
      const errorMsg = [
        !result.availability.success && `avail: ${result.availability.errorMessage}`,
        !result.rates.success && `rates: ${result.rates.errorMessage}`,
        !result.restrictions.success && `restr: ${result.restrictions.errorMessage}`,
      ]
        .filter(Boolean)
        .join('; ');

      await this.handleJobFailure(syncLogId, job, errorMsg);
      return { success: false, error: errorMsg };
    } catch (err: any) {
      await this.handleJobFailure(syncLogId, job, err.message);
      throw err; // Re-throw so BullMQ retries
    }
  }

  // ── Booking Poll ──────────────────────────────────────────

  private async handleBookingPoll(job: ChannelJob<BookingPollJobPayload>): Promise<ChannelJobResult> {
    const { data } = job;
    const syncLogId = data.syncLogId;

    await this.updateSyncLog(syncLogId, {
      status: 'PROCESSING',
      startedAt: new Date(),
      attempts: job.attemptsMade + 1,
    });

    try {
      const adapter = this.adapterRegistry.resolve(data.channelCode);
      if (!adapter) {
        const err = `No adapter registered for ${data.channelCode}`;
        await this.handleJobFailure(syncLogId, job, err);
        return { success: false, error: err };
      }

      const reservations = await adapter.fetchReservations(data.credentials, {
        startDate: data.windowStartDate,
        endDate: data.windowEndDate,
      });

      let imported = 0;
      for (const canonical of reservations) {
        const result = await this.bookingImport.importBooking({
          propertyId: data.propertyId,
          channelCode: data.channelCode,
          rawPayload: canonical,
          canonical,
          actorUserId: 'system',
        });
        if (result.status === 'imported') imported++;
      }

      await this.updateSyncLog(syncLogId, {
        status: 'COMPLETED',
        completedAt: new Date(),
        responseData: { polled: reservations.length, imported } as any,
      });

      await this.audit.recordEvent({
        actorId: 'system',
        propertyId: data.propertyId,
        action: 'CHANNEL_JOB_BOOKING_POLL_COMPLETED',
        entityType: 'channel_sync_log',
        entityId: syncLogId ?? data.channelId,
        beforeState: null,
        afterState: { polled: reservations.length, imported },
        ipAddress: null,
      });

      return { success: true };
    } catch (err: any) {
      await this.handleJobFailure(syncLogId, job, err.message);
      throw err;
    }
  }

  // ── Reservation Acknowledgement ───────────────────────────

  private async handleReservationAck(job: ChannelJob<ReservationAckJobPayload>): Promise<ChannelJobResult> {
    const { data } = job;
    const syncLogId = data.syncLogId;

    await this.updateSyncLog(syncLogId, {
      status: 'PROCESSING',
      startedAt: new Date(),
      attempts: job.attemptsMade + 1,
    });

    try {
      const adapter = this.adapterRegistry.resolve(data.channelCode);
      if (!adapter) {
        const err = `No adapter registered for ${data.channelCode}`;
        await this.handleJobFailure(syncLogId, job, err);
        return { success: false, error: err };
      }

      await adapter.acknowledgeReservation(data.credentials, data.externalBookingId);

      await this.updateSyncLog(syncLogId, {
        status: 'COMPLETED',
        completedAt: new Date(),
      });

      await this.audit.recordEvent({
        actorId: 'system',
        propertyId: data.propertyId,
        action: 'CHANNEL_JOB_RESERVATION_ACK_COMPLETED',
        entityType: 'channel_sync_log',
        entityId: syncLogId ?? data.channelId,
        beforeState: null,
        afterState: { externalBookingId: data.externalBookingId },
        ipAddress: null,
      });

      return { success: true };
    } catch (err: any) {
      await this.handleJobFailure(syncLogId, job, err.message);
      throw err;
    }
  }

  // ── Helpers ───────────────────────────────────────────────

  private async handleJobFailure(
    syncLogId: string | undefined,
    job: ChannelJob,
    errorMessage: string,
  ): Promise<void> {
    const isLastAttempt = job.attemptsMade + 1 >= CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS;
    const status = 'FAILED';
    const finalMessage = isLastAttempt ? `[DEAD_LETTER] ${errorMessage}` : errorMessage;

    await this.updateSyncLog(syncLogId, {
      status,
      errorMessage: finalMessage,
    });

    if (isLastAttempt) {
      this.logger.error(
        `Job ${job.name} moved to dead letter after ${CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS} attempts: ${errorMessage}`,
      );
    }
  }

  private async updateSyncLog(
    syncLogId: string | undefined,
    data: Record<string, unknown>,
  ): Promise<void> {
    if (!syncLogId) return;
    try {
      await this.prisma.channelSyncLog.update({
        where: { id: syncLogId },
        data: data as any,
      });
    } catch {
      this.logger.warn(`Failed to update sync log ${syncLogId}`);
    }
  }
}
