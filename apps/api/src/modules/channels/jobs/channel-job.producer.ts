import { Injectable, Logger } from '@nestjs/common';
import { QueueService } from '../../queue/queue.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CHANNEL_QUEUE,
  CHANNEL_JOB_NAMES,
  CHANNEL_JOB_DEFAULTS,
  AriPushJobPayload,
  BookingPollJobPayload,
  ReservationAckJobPayload,
} from './channel-job.types';

@Injectable()
export class ChannelJobProducer {
  private readonly logger = new Logger(ChannelJobProducer.name);

  constructor(
    private readonly queue: QueueService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Enqueue an ARI push job for a specific channel.
   * Creates a sync log in PENDING state and attaches its ID to the job.
   */
  async enqueueAriPush(params: {
    channelId: string;
    propertyId: string;
    channelCode: string;
    startDate: string;
    endDate: string;
    trigger: AriPushJobPayload['trigger'];
  }): Promise<string> {
    const syncLog = await this.prisma.channelSyncLog.create({
      data: {
        channelId: params.channelId,
        direction: 'PUSH',
        syncType: 'full_ari',
        status: 'PENDING',
        payload: {
          trigger: params.trigger,
          dateRange: { start: params.startDate, end: params.endDate },
        } as any,
        attempts: 0,
      },
    });

    const payload: AriPushJobPayload = {
      channelId: params.channelId,
      propertyId: params.propertyId,
      channelCode: params.channelCode,
      startDate: params.startDate,
      endDate: params.endDate,
      trigger: params.trigger,
      syncLogId: syncLog.id,
    };

    await this.queue.enqueue({
      queue: CHANNEL_QUEUE,
      jobName: CHANNEL_JOB_NAMES.ARI_PUSH,
      propertyId: params.propertyId,
      idempotencyKey: `ari-push:${params.channelId}:${params.startDate}:${params.endDate}:${params.trigger}`,
      payload,
      options: {
        attempts: CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS,
        backoff: {
          type: CHANNEL_JOB_DEFAULTS.BACKOFF_TYPE,
          delay: CHANNEL_JOB_DEFAULTS.BACKOFF_DELAY_MS,
        },
      },
    });

    this.logger.log(
      `Enqueued ARI push: channel=${params.channelId} trigger=${params.trigger} syncLog=${syncLog.id}`,
    );

    return syncLog.id;
  }

  /**
   * Enqueue a booking poll job for a specific channel.
   */
  async enqueueBookingPoll(params: {
    channelId: string;
    propertyId: string;
    channelCode: string;
    credentials: Record<string, unknown>;
    windowStartDate: string;
    windowEndDate: string;
  }): Promise<string> {
    const syncLog = await this.prisma.channelSyncLog.create({
      data: {
        channelId: params.channelId,
        direction: 'PULL',
        syncType: 'booking_poll',
        status: 'PENDING',
        attempts: 0,
      },
    });

    const payload: BookingPollJobPayload = {
      channelId: params.channelId,
      propertyId: params.propertyId,
      channelCode: params.channelCode,
      credentials: params.credentials,
      windowStartDate: params.windowStartDate,
      windowEndDate: params.windowEndDate,
      syncLogId: syncLog.id,
    };

    await this.queue.enqueue({
      queue: CHANNEL_QUEUE,
      jobName: CHANNEL_JOB_NAMES.BOOKING_POLL,
      propertyId: params.propertyId,
      payload,
      options: {
        attempts: CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS,
        backoff: {
          type: CHANNEL_JOB_DEFAULTS.BACKOFF_TYPE,
          delay: CHANNEL_JOB_DEFAULTS.BACKOFF_DELAY_MS,
        },
      },
    });

    this.logger.log(
      `Enqueued booking poll: channel=${params.channelId} syncLog=${syncLog.id}`,
    );

    return syncLog.id;
  }

  /**
   * Enqueue a reservation acknowledgement job.
   */
  async enqueueReservationAck(params: {
    channelId: string;
    propertyId: string;
    channelCode: string;
    externalBookingId: string;
    credentials: Record<string, unknown>;
  }): Promise<string> {
    const syncLog = await this.prisma.channelSyncLog.create({
      data: {
        channelId: params.channelId,
        direction: 'PUSH',
        syncType: 'reservation_ack',
        status: 'PENDING',
        payload: { externalBookingId: params.externalBookingId } as any,
        attempts: 0,
      },
    });

    const payload: ReservationAckJobPayload = {
      channelId: params.channelId,
      propertyId: params.propertyId,
      channelCode: params.channelCode,
      externalBookingId: params.externalBookingId,
      credentials: params.credentials,
      syncLogId: syncLog.id,
    };

    await this.queue.enqueue({
      queue: CHANNEL_QUEUE,
      jobName: CHANNEL_JOB_NAMES.RESERVATION_ACK,
      propertyId: params.propertyId,
      idempotencyKey: `res-ack:${params.channelCode}:${params.externalBookingId}`,
      payload,
      options: {
        attempts: CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS,
        backoff: {
          type: CHANNEL_JOB_DEFAULTS.BACKOFF_TYPE,
          delay: CHANNEL_JOB_DEFAULTS.BACKOFF_DELAY_MS,
        },
      },
    });

    this.logger.log(
      `Enqueued reservation ack: ${params.channelCode}:${params.externalBookingId} syncLog=${syncLog.id}`,
    );

    return syncLog.id;
  }
}
