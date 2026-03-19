import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AvailabilityService } from '../availability/availability.service';
import { RatesService } from '../rates/rates.service';
import { RestrictionsService } from '../restrictions/restrictions.service';
import { ChannelsService } from './channels.service';
import { ChannelAdapterRegistry } from './adapters/channel-adapter.registry';
import {
  InventoryPushPayload,
  RatePushPayload,
  RestrictionPushPayload,
  PushResult,
} from './interfaces/channel-adapter.interface';

export interface SyncResult {
  channelId: string;
  channelCode: string;
  syncType: 'inventory' | 'rates' | 'restrictions' | 'full_ari';
  availability?: PushResult;
  rates?: PushResult;
  restrictions?: PushResult;
  allSuccess: boolean;
  errors: string[];
  syncLogId?: string;
}

/**
 * ChannelSyncService — Orchestrates outbound sync of inventory, rates,
 * and restrictions to connected OTA channels.
 *
 * Builds canonical payloads from internal sources (AvailabilityService,
 * RatesService, RestrictionsService) and dispatches through the adapter
 * registry. Logs events, updates channel health, and records conflicts.
 */
@Injectable()
export class ChannelSyncService {
  private readonly logger = new Logger(ChannelSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly availability: AvailabilityService,
    private readonly rates: RatesService,
    private readonly restrictions: RestrictionsService,
    private readonly channels: ChannelsService,
    private readonly adapterRegistry: ChannelAdapterRegistry,
  ) {}

  // ── Inventory-only push ────────────────────────────────────

  async pushInventory(params: {
    channelId: string;
    propertyId: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }): Promise<SyncResult> {
    const channel = await this.getActiveChannel(params.channelId, params.propertyId);
    const adapter = this.resolveAdapterOrThrow(channel.channelCode);

    const payload = await this.buildInventoryPayload(channel, params);

    const syncLog = await this.createSyncLog(channel.id, 'PUSH', 'inventory');

    try {
      const result = await adapter.pushAvailability(payload);
      await this.finalizeSyncLog(syncLog.id, result, payload);
      await this.updateChannelHealth(channel.id, result.success);

      await this.recordEvent(channel, params, 'INVENTORY_PUSH', result);

      return {
        channelId: channel.id,
        channelCode: channel.channelCode,
        syncType: 'inventory',
        availability: result,
        allSuccess: result.success,
        errors: result.success ? [] : [result.errorMessage ?? 'Unknown error'],
        syncLogId: syncLog.id,
      };
    } catch (err: any) {
      await this.failSyncLog(syncLog.id, err.message);
      await this.updateChannelHealth(channel.id, false, err.message);
      throw err;
    }
  }

  // ── Rates-only push ────────────────────────────────────────

  async pushRates(params: {
    channelId: string;
    propertyId: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }): Promise<SyncResult> {
    const channel = await this.getActiveChannel(params.channelId, params.propertyId);
    const adapter = this.resolveAdapterOrThrow(channel.channelCode);

    const payload = await this.buildRatePayload(channel, params);

    const syncLog = await this.createSyncLog(channel.id, 'PUSH', 'rates');

    try {
      const result = await adapter.pushRates(payload);
      await this.finalizeSyncLog(syncLog.id, result, payload);
      await this.updateChannelHealth(channel.id, result.success);

      await this.recordEvent(channel, params, 'RATE_PUSH', result);

      return {
        channelId: channel.id,
        channelCode: channel.channelCode,
        syncType: 'rates',
        rates: result,
        allSuccess: result.success,
        errors: result.success ? [] : [result.errorMessage ?? 'Unknown error'],
        syncLogId: syncLog.id,
      };
    } catch (err: any) {
      await this.failSyncLog(syncLog.id, err.message);
      await this.updateChannelHealth(channel.id, false, err.message);
      throw err;
    }
  }

  // ── Restrictions-only push ─────────────────────────────────

  async pushRestrictions(params: {
    channelId: string;
    propertyId: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }): Promise<SyncResult> {
    const channel = await this.getActiveChannel(params.channelId, params.propertyId);
    const adapter = this.resolveAdapterOrThrow(channel.channelCode);

    const payload = await this.buildRestrictionPayload(channel, params);

    const syncLog = await this.createSyncLog(channel.id, 'PUSH', 'restrictions');

    try {
      const result = await adapter.pushRestrictions(payload);
      await this.finalizeSyncLog(syncLog.id, result, payload);
      await this.updateChannelHealth(channel.id, result.success);

      await this.recordEvent(channel, params, 'RESTRICTION_PUSH', result);

      return {
        channelId: channel.id,
        channelCode: channel.channelCode,
        syncType: 'restrictions',
        restrictions: result,
        allSuccess: result.success,
        errors: result.success ? [] : [result.errorMessage ?? 'Unknown error'],
        syncLogId: syncLog.id,
      };
    } catch (err: any) {
      await this.failSyncLog(syncLog.id, err.message);
      await this.updateChannelHealth(channel.id, false, err.message);
      throw err;
    }
  }

  // ── Full ARI push ──────────────────────────────────────────

  async pushFullAri(params: {
    channelId: string;
    propertyId: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }): Promise<SyncResult> {
    const channel = await this.getActiveChannel(params.channelId, params.propertyId);
    const adapter = this.resolveAdapterOrThrow(channel.channelCode);

    const [inventoryPayload, ratePayload, restrictionPayload] = await Promise.all([
      this.buildInventoryPayload(channel, params),
      this.buildRatePayload(channel, params),
      this.buildRestrictionPayload(channel, params),
    ]);

    const syncLog = await this.createSyncLog(channel.id, 'PUSH', 'full_ari');

    try {
      const [availResult, rateResult, restrResult] = await Promise.all([
        adapter.pushAvailability(inventoryPayload),
        adapter.pushRates(ratePayload),
        adapter.pushRestrictions(restrictionPayload),
      ]);

      const allSuccess =
        availResult.success && rateResult.success && restrResult.success;

      const errors: string[] = [];
      if (!availResult.success) errors.push(`availability: ${availResult.errorMessage}`);
      if (!rateResult.success) errors.push(`rates: ${rateResult.errorMessage}`);
      if (!restrResult.success) errors.push(`restrictions: ${restrResult.errorMessage}`);

      await this.finalizeSyncLog(syncLog.id, { success: allSuccess, errorMessage: errors.join('; ') }, {
        inventory: inventoryPayload,
        rates: ratePayload,
        restrictions: restrictionPayload,
      });

      await this.updateChannelHealth(channel.id, allSuccess, allSuccess ? undefined : errors.join('; '));

      await this.audit.recordEvent({
        actorId: params.actorUserId,
        propertyId: params.propertyId,
        action: 'CHANNEL_FULL_ARI_PUSH',
        entityType: 'channel',
        entityId: channel.id,
        beforeState: null,
        afterState: {
          syncLogId: syncLog.id,
          allSuccess,
          errors,
          dateRange: { start: params.startDate, end: params.endDate },
        },
        ipAddress: null,
      });

      return {
        channelId: channel.id,
        channelCode: channel.channelCode,
        syncType: 'full_ari',
        availability: availResult,
        rates: rateResult,
        restrictions: restrResult,
        allSuccess,
        errors,
        syncLogId: syncLog.id,
      };
    } catch (err: any) {
      await this.failSyncLog(syncLog.id, err.message);
      await this.updateChannelHealth(channel.id, false, err.message);
      throw err;
    }
  }

  // ── Push to ALL active channels for a property ─────────────

  async pushToAllChannels(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
    syncType: 'inventory' | 'rates' | 'restrictions' | 'full_ari';
    actorUserId: string;
  }): Promise<SyncResult[]> {
    const channels = await (this.prisma as any).channel.findMany({
      where: {
        propertyId: params.propertyId,
        status: 'ACTIVE',
        syncEnabled: true,
      },
    });

    const results: SyncResult[] = [];

    for (const channel of channels) {
      try {
        let result: SyncResult;
        const common = {
          channelId: channel.id,
          propertyId: params.propertyId,
          startDate: params.startDate,
          endDate: params.endDate,
          actorUserId: params.actorUserId,
        };

        switch (params.syncType) {
          case 'inventory':
            result = await this.pushInventory(common);
            break;
          case 'rates':
            result = await this.pushRates(common);
            break;
          case 'restrictions':
            result = await this.pushRestrictions(common);
            break;
          default:
            result = await this.pushFullAri(common);
        }
        results.push(result);
      } catch (err: any) {
        this.logger.error(
          `Sync failed for channel ${channel.id} (${channel.channelCode}): ${err.message}`,
        );
        results.push({
          channelId: channel.id,
          channelCode: channel.channelCode,
          syncType: params.syncType,
          allSuccess: false,
          errors: [err.message],
        });
      }
    }

    return results;
  }

  // ── Payload builders ───────────────────────────────────────

  private async buildInventoryPayload(
    channel: any,
    params: { propertyId: string; startDate: string; endDate: string },
  ): Promise<InventoryPushPayload> {
    const roomMappings = await this.channels.getRoomMappingsByChannel(channel.id);
    const items: InventoryPushPayload['items'] = [];

    for (const rm of roomMappings) {
      if (!rm.pushAri || !rm.isActive) continue;

      const avail = await this.availability.getAvailability({
        propertyId: params.propertyId,
        roomTypeId: rm.roomTypeId,
        startDate: params.startDate,
        endDate: params.endDate,
      });

      items.push({
        externalRoomId: rm.externalRoomId,
        dates: avail.map((a: any) => ({
          date: a.date,
          available: a.available,
        })),
      });
    }

    return {
      channelId: channel.id,
      propertyId: params.propertyId,
      items,
    };
  }

  private async buildRatePayload(
    channel: any,
    params: { propertyId: string; startDate: string; endDate: string },
  ): Promise<RatePushPayload> {
    const roomMappings = await this.channels.getRoomMappingsByChannel(channel.id);
    const ratePlanMappings = await this.channels.getRatePlanMappingsByChannel(channel.id);
    const items: RatePushPayload['items'] = [];

    for (const rpm of ratePlanMappings) {
      if (!rpm.pushAri || !rpm.isActive) continue;

      for (const rm of roomMappings) {
        if (!rm.pushAri || !rm.isActive) continue;

        const dates = this.generateDateRange(params.startDate, params.endDate);
        const rateDates: Array<{ date: string; amount: number; currency: string }> = [];

        for (const dateStr of dates) {
          try {
            const result = await this.rates.calculateRate({
              propertyId: params.propertyId,
              ratePlanId: rpm.ratePlanId,
              roomTypeId: rm.roomTypeId,
              date: new Date(dateStr),
              adults: 2,
              children: 0,
            });
            rateDates.push({ date: dateStr, amount: result.amount, currency: 'USD' });
          } catch {
            // Skip dates where rate calculation fails
          }
        }

        if (rateDates.length > 0) {
          items.push({
            externalRoomId: rm.externalRoomId,
            externalRatePlanId: rpm.externalRatePlanId,
            dates: rateDates,
          });
        }
      }
    }

    return {
      channelId: channel.id,
      propertyId: params.propertyId,
      items,
    };
  }

  private async buildRestrictionPayload(
    channel: any,
    params: { propertyId: string; startDate: string; endDate: string },
  ): Promise<RestrictionPushPayload> {
    const roomMappings = await this.channels.getRoomMappingsByChannel(channel.id);
    const items: RestrictionPushPayload['items'] = [];

    for (const rm of roomMappings) {
      if (!rm.pushAri || !rm.isActive) continue;

      const dates = this.generateDateRange(params.startDate, params.endDate);
      const restrictionDates: RestrictionPushPayload['items'][0]['dates'] = [];

      for (const dateStr of dates) {
        const dayRestrictions = await this.restrictions.getRestrictions({
          propertyId: params.propertyId,
          roomTypeId: rm.roomTypeId,
          startDate: dateStr,
          endDate: dateStr,
        });

        const r = dayRestrictions[0];
        restrictionDates.push({
          date: dateStr,
          stopSell: r?.stopSell ?? false,
          closedToArrival: r?.closedToArrival ?? false,
          closedToDeparture: r?.closedToDeparture ?? false,
          minLos: r?.minLos ?? undefined,
          maxLos: r?.maxLos ?? undefined,
        });
      }

      items.push({
        externalRoomId: rm.externalRoomId,
        dates: restrictionDates,
      });
    }

    return {
      channelId: channel.id,
      propertyId: params.propertyId,
      items,
    };
  }

  // ── Helpers ────────────────────────────────────────────────

  private async getActiveChannel(channelId: string, propertyId: string) {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });
    if (!channel) {
      throw new NotFoundException({
        code: 'SYNC_001',
        message: 'Channel not found for this property',
      });
    }
    if (channel.status !== 'ACTIVE') {
      throw new NotFoundException({
        code: 'SYNC_002',
        message: `Channel is not active (status: ${channel.status})`,
      });
    }
    if ((channel as any).syncEnabled === false) {
      throw new NotFoundException({
        code: 'SYNC_003',
        message: 'Sync is disabled for this channel',
      });
    }
    return channel;
  }

  private resolveAdapterOrThrow(channelCode: string) {
    const adapter = this.adapterRegistry.resolve(channelCode);
    if (!adapter) {
      throw new NotFoundException({
        code: 'SYNC_004',
        message: `No adapter registered for channel code: ${channelCode}`,
      });
    }
    return adapter;
  }

  private async createSyncLog(channelId: string, direction: string, syncType: string) {
    return this.prisma.channelSyncLog.create({
      data: {
        channelId,
        direction: direction as any,
        syncType,
        status: 'PROCESSING',
        startedAt: new Date(),
        attempts: 1,
      },
    });
  }

  private async finalizeSyncLog(syncLogId: string, result: PushResult, payload: unknown) {
    await this.prisma.channelSyncLog.update({
      where: { id: syncLogId },
      data: {
        status: result.success ? 'COMPLETED' : 'FAILED',
        completedAt: new Date(),
        payload: payload as any,
        responseData: result as any,
        errorMessage: result.errorMessage ?? null,
      },
    });
  }

  private async failSyncLog(syncLogId: string, errorMessage: string) {
    await this.prisma.channelSyncLog.update({
      where: { id: syncLogId },
      data: {
        status: 'FAILED',
        completedAt: new Date(),
        errorMessage,
      },
    });
  }

  private async updateChannelHealth(channelId: string, success: boolean, error?: string) {
    const now = new Date();
    const data: Record<string, any> = {
      lastSyncAt: now,
    };

    if (success) {
      data.lastSuccessfulSyncAt = now;
      data.healthStatus = 'healthy';
    } else {
      data.lastFailedSyncAt = now;
      data.lastFailedSyncError = error ?? 'Unknown error';
      data.healthStatus = 'degraded';
    }

    await this.prisma.channel.update({
      where: { id: channelId },
      data,
    });
  }

  private async recordEvent(
    channel: any,
    params: { propertyId: string; actorUserId: string },
    eventType: string,
    result: PushResult,
  ) {
    await (this.prisma as any).channelEvent.create({
      data: {
        channelId: channel.id,
        propertyId: params.propertyId,
        eventType: eventType as any,
        direction: 'PUSH',
        status: result.success ? 'completed' : 'failed',
        responsePayload: result as any,
        processedAt: new Date(),
      },
    });
  }

  private generateDateRange(startDate: string, endDate: string): string[] {
    const dates: string[] = [];
    const cursor = new Date(startDate);
    const end = new Date(endDate);
    while (cursor < end) {
      dates.push(cursor.toISOString().slice(0, 10));
      cursor.setDate(cursor.getDate() + 1);
    }
    return dates;
  }
}
