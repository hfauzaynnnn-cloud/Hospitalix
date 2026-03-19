import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ChannelAdapterRegistry } from './adapters/channel-adapter.registry';
import { ChannelJobProducer } from './jobs/channel-job.producer';

@Injectable()
export class ChannelAdminService {
  private readonly logger = new Logger(ChannelAdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adapterRegistry: ChannelAdapterRegistry,
    private readonly jobProducer: ChannelJobProducer,
  ) {}

  // ── Manual ARI Push ───────────────────────────────────────

  async triggerAriPush(params: {
    channelId: string;
    propertyId: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.channelId, params.propertyId);

    const syncLogId = await this.jobProducer.enqueueAriPush({
      channelId: channel.id,
      propertyId: params.propertyId,
      channelCode: channel.channelCode,
      startDate: params.startDate,
      endDate: params.endDate,
      trigger: 'manual',
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ADMIN_ARI_PUSH_TRIGGERED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: { syncLogId, startDate: params.startDate, endDate: params.endDate },
      ipAddress: null,
    });

    return { syncLogId, channelId: channel.id, channelCode: channel.channelCode };
  }

  // ── Manual Booking Poll ───────────────────────────────────

  async triggerBookingPoll(params: {
    channelId: string;
    propertyId: string;
    windowStartDate: string;
    windowEndDate: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.channelId, params.propertyId);

    const credentials = channel.credentialsEncrypted
      ? JSON.parse(channel.credentialsEncrypted)
      : {};

    const syncLogId = await this.jobProducer.enqueueBookingPoll({
      channelId: channel.id,
      propertyId: params.propertyId,
      channelCode: channel.channelCode,
      credentials,
      windowStartDate: params.windowStartDate,
      windowEndDate: params.windowEndDate,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ADMIN_BOOKING_POLL_TRIGGERED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: { syncLogId, windowStartDate: params.windowStartDate, windowEndDate: params.windowEndDate },
      ipAddress: null,
    });

    return { syncLogId, channelId: channel.id, channelCode: channel.channelCode };
  }

  // ── Sync Logs ─────────────────────────────────────────────

  async listSyncLogs(params: {
    channelId: string;
    propertyId: string;
    limit?: number;
    offset?: number;
  }) {
    await this.findChannelOrThrow(params.channelId, params.propertyId);

    const [logs, total] = await Promise.all([
      this.prisma.channelSyncLog.findMany({
        where: { channelId: params.channelId },
        orderBy: { createdAt: 'desc' },
        take: params.limit ?? 50,
        skip: params.offset ?? 0,
      }),
      this.prisma.channelSyncLog.count({
        where: { channelId: params.channelId },
      }),
    ]);

    return { logs, total };
  }

  async getSyncLogDetail(syncLogId: string) {
    const log = await this.prisma.channelSyncLog.findUnique({
      where: { id: syncLogId },
      include: { channel: true },
    });
    if (!log) {
      throw new NotFoundException({
        code: 'ADMIN_001',
        message: 'Sync log not found',
      });
    }
    return log;
  }

  // ── Retry Dead-Letter / Failed ────────────────────────────

  async retrySyncLog(params: {
    syncLogId: string;
    actorUserId: string;
    propertyId: string;
  }) {
    const log = await this.prisma.channelSyncLog.findUnique({
      where: { id: params.syncLogId },
      include: { channel: true },
    });

    if (!log) {
      throw new NotFoundException({
        code: 'ADMIN_002',
        message: 'Sync log not found',
      });
    }

    if (log.status !== 'FAILED') {
      throw new BadRequestException({
        code: 'ADMIN_003',
        message: `Cannot retry sync log in status '${log.status}'. Only FAILED logs can be retried.`,
      });
    }

    // Re-enqueue based on syncType
    let newSyncLogId: string;
    const channel = log.channel;
    const credentials = channel.credentialsEncrypted
      ? JSON.parse(channel.credentialsEncrypted)
      : {};

    const payload = (log.payload ?? {}) as Record<string, any>;

    if (log.syncType === 'full_ari') {
      const dateRange = payload.dateRange ?? {};
      newSyncLogId = await this.jobProducer.enqueueAriPush({
        channelId: channel.id,
        propertyId: channel.propertyId,
        channelCode: channel.channelCode,
        startDate: dateRange.start ?? new Date().toISOString().slice(0, 10),
        endDate: dateRange.end ?? new Date().toISOString().slice(0, 10),
        trigger: 'manual',
      });
    } else if (log.syncType === 'booking_poll') {
      newSyncLogId = await this.jobProducer.enqueueBookingPoll({
        channelId: channel.id,
        propertyId: channel.propertyId,
        channelCode: channel.channelCode,
        credentials,
        windowStartDate: new Date().toISOString().slice(0, 10),
        windowEndDate: new Date().toISOString().slice(0, 10),
      });
    } else if (log.syncType === 'reservation_ack') {
      const externalId = payload.externalBookingId ?? '';
      newSyncLogId = await this.jobProducer.enqueueReservationAck({
        channelId: channel.id,
        propertyId: channel.propertyId,
        channelCode: channel.channelCode,
        externalBookingId: externalId,
        credentials,
      });
    } else {
      throw new BadRequestException({
        code: 'ADMIN_004',
        message: `Unknown sync type: ${log.syncType}`,
      });
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: channel.propertyId,
      action: 'CHANNEL_ADMIN_SYNC_RETRIED',
      entityType: 'channel_sync_log',
      entityId: params.syncLogId,
      beforeState: { status: log.status, errorMessage: log.errorMessage },
      afterState: { newSyncLogId },
      ipAddress: null,
    });

    return { originalSyncLogId: params.syncLogId, newSyncLogId };
  }

  // ── Connection Test ───────────────────────────────────────

  async testConnection(params: {
    channelId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.channelId, params.propertyId);

    const adapter = this.adapterRegistry.resolve(channel.channelCode);
    if (!adapter) {
      throw new BadRequestException({
        code: 'ADMIN_005',
        message: `No adapter registered for channel code: ${channel.channelCode}`,
      });
    }

    const credentials = channel.credentialsEncrypted
      ? JSON.parse(channel.credentialsEncrypted)
      : {};

    const result = await adapter.validateConnection(credentials);

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ADMIN_CONNECTION_TESTED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: { valid: result.valid, error: result.error },
      ipAddress: null,
    });

    return { channelId: channel.id, channelCode: channel.channelCode, ...result };
  }

  // ── Sync Room Types from OTA ──────────────────────────────

  async syncRoomTypes(params: {
    channelId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.channelId, params.propertyId);

    const adapter = this.adapterRegistry.resolve(channel.channelCode);
    if (!adapter) {
      throw new BadRequestException({
        code: 'ADMIN_006',
        message: `No adapter registered for channel code: ${channel.channelCode}`,
      });
    }

    const credentials = channel.credentialsEncrypted
      ? JSON.parse(channel.credentialsEncrypted)
      : {};

    const externalRooms = await adapter.fetchRoomTypes(credentials);

    const results: Array<{ externalId: string; name: string; action: 'created' | 'updated' }> = [];

    for (const ext of externalRooms) {
      const existing = await this.prisma.channelRoomMapping.findUnique({
        where: {
          uq_channel_ext_room: {
            channelId: channel.id,
            externalRoomId: ext.externalId,
          },
        },
      });

      if (existing) {
        await this.prisma.channelRoomMapping.update({
          where: { id: existing.id },
          data: { externalRoomName: ext.name },
        });
        results.push({ externalId: ext.externalId, name: ext.name, action: 'updated' });
      } else {
        await this.prisma.channelRoomMapping.create({
          data: {
            channelId: channel.id,
            roomTypeId: '', // placeholder — user must map manually
            externalRoomId: ext.externalId,
            externalRoomName: ext.name,
            pushAri: false, // disabled until mapped
          },
        });
        results.push({ externalId: ext.externalId, name: ext.name, action: 'created' });
      }
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ADMIN_ROOM_TYPES_SYNCED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: { fetched: externalRooms.length, results },
      ipAddress: null,
    });

    return { channelId: channel.id, fetched: externalRooms.length, results };
  }

  // ── Sync Rate Plans from OTA ──────────────────────────────

  async syncRatePlans(params: {
    channelId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.channelId, params.propertyId);

    const adapter = this.adapterRegistry.resolve(channel.channelCode);
    if (!adapter) {
      throw new BadRequestException({
        code: 'ADMIN_007',
        message: `No adapter registered for channel code: ${channel.channelCode}`,
      });
    }

    const credentials = channel.credentialsEncrypted
      ? JSON.parse(channel.credentialsEncrypted)
      : {};

    const externalPlans = await adapter.fetchRatePlans(credentials);

    const results: Array<{ externalId: string; name: string; action: 'created' | 'updated' }> = [];

    for (const ext of externalPlans) {
      const existing = await this.prisma.channelRatePlanMapping.findUnique({
        where: {
          uq_channel_ext_rate_plan: {
            channelId: channel.id,
            externalRatePlanId: ext.externalId,
          },
        },
      });

      if (existing) {
        await this.prisma.channelRatePlanMapping.update({
          where: { id: existing.id },
          data: { externalRatePlanName: ext.name },
        });
        results.push({ externalId: ext.externalId, name: ext.name, action: 'updated' });
      } else {
        await this.prisma.channelRatePlanMapping.create({
          data: {
            channelId: channel.id,
            ratePlanId: '', // placeholder — user must map manually
            externalRatePlanId: ext.externalId,
            externalRatePlanName: ext.name,
            pushAri: false, // disabled until mapped
          },
        });
        results.push({ externalId: ext.externalId, name: ext.name, action: 'created' });
      }
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ADMIN_RATE_PLANS_SYNCED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: { fetched: externalPlans.length, results },
      ipAddress: null,
    });

    return { channelId: channel.id, fetched: externalPlans.length, results };
  }

  // ── Internals ─────────────────────────────────────────────

  private async findChannelOrThrow(channelId: string, propertyId: string) {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });
    if (!channel) {
      throw new NotFoundException({
        code: 'CH_002',
        message: 'Channel not found for this property',
      });
    }
    return channel;
  }
}
