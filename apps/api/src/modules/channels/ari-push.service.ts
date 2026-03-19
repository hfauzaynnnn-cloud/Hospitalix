import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AvailabilityService } from '../availability/availability.service';
import { RatesService } from '../rates/rates.service';
import { RestrictionsService } from '../restrictions/restrictions.service';
import { ChannelsService } from './channels.service';
import { ChannelAdapterRegistry } from './adapters/channel-adapter.registry';
import {
  InventoryPushPayload,
  PushResult,
  RatePushPayload,
  RestrictionPushPayload,
} from './interfaces/channel-adapter.interface';

@Injectable()
export class AriPushService {
  private readonly logger = new Logger(AriPushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly availability: AvailabilityService,
    private readonly rates: RatesService,
    private readonly restrictions: RestrictionsService,
    private readonly channels: ChannelsService,
    private readonly adapterRegistry: ChannelAdapterRegistry,
  ) {}

  /**
   * Build the full ARI push payload for a channel across a date range.
   * This does NOT send to the OTA — it generates the canonical payload
   * that an adapter would use.
   */
  async buildAriPayload(params: {
    channelId: string;
    propertyId: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }): Promise<{
    availability: InventoryPushPayload;
    rates: RatePushPayload;
    restrictions: RestrictionPushPayload;
  }> {
    const channel = await this.channels.getChannel(params.channelId, params.propertyId);

    const roomMappings = await this.channels.getRoomMappingsByChannel(channel.id);
    const ratePlanMappings = await this.channels.getRatePlanMappingsByChannel(channel.id);

    // ── Build availability payload ────────────────────────
    const availItems: InventoryPushPayload['items'] = [];

    for (const rm of roomMappings) {
      if (!rm.pushAri) continue;

      const avail = await this.availability.getAvailability({
        propertyId: params.propertyId,
        roomTypeId: rm.roomTypeId,
        startDate: params.startDate,
        endDate: params.endDate,
      });

      availItems.push({
        externalRoomId: rm.externalRoomId,
        dates: avail.map((a: { date: string; available: number }) => ({
          date: a.date,
          available: a.available,
        })),
      });
    }

    // ── Build rates payload ───────────────────────────────
    const rateItems: RatePushPayload['items'] = [];

    for (const rpm of ratePlanMappings) {
      if (!rpm.pushAri) continue;

      // Find which room types this rate plan maps to via room mappings
      for (const rm of roomMappings) {
        if (!rm.pushAri) continue;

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
            // Skip dates where rate calculation fails (no rate configured)
            this.logger.warn(
              `Rate calc failed for plan=${rpm.ratePlanId} room=${rm.roomTypeId} date=${dateStr}`,
            );
          }
        }

        if (rateDates.length > 0) {
          rateItems.push({
            externalRoomId: rm.externalRoomId,
            externalRatePlanId: rpm.externalRatePlanId,
            dates: rateDates,
          });
        }
      }
    }

    // ── Build restrictions payload ────────────────────────
    const restrictionItems: RestrictionPushPayload['items'] = [];

    for (const rm of roomMappings) {
      if (!rm.pushAri) continue;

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

      restrictionItems.push({
        externalRoomId: rm.externalRoomId,
        dates: restrictionDates,
      });
    }

    const availabilityPayload: InventoryPushPayload = {
      channelId: channel.id,
      propertyId: params.propertyId,
      items: availItems,
    };
    const ratesPayload: RatePushPayload = {
      channelId: channel.id,
      propertyId: params.propertyId,
      items: rateItems,
    };
    const restrictionsPayload: RestrictionPushPayload = {
      channelId: channel.id,
      propertyId: params.propertyId,
      items: restrictionItems,
    };

    // ── Log the sync attempt ──────────────────────────────
    await this.prisma.channelSyncLog.create({
      data: {
        channelId: channel.id,
        direction: 'PUSH',
        syncType: 'full_ari',
        status: 'COMPLETED',
        payload: {
          availability: availabilityPayload,
          rates: ratesPayload,
          restrictions: restrictionsPayload,
        } as any,
        startedAt: new Date(),
        completedAt: new Date(),
        attempts: 1,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ARI_PUSH',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: {
        syncType: 'full_ari',
        dateRange: { start: params.startDate, end: params.endDate },
        roomMappings: roomMappings.length,
        ratePlanMappings: ratePlanMappings.length,
      },
      ipAddress: null,
    });

    return {
      availability: availabilityPayload,
      rates: ratesPayload,
      restrictions: restrictionsPayload,
    };
  }

  /**
   * Build the canonical ARI payload AND dispatch it through the registered
   * adapter for the channel's code. Returns per-segment push results.
   */
  async pushAriToChannel(params: {
    channelId: string;
    propertyId: string;
    channelCode: string;
    startDate: string;
    endDate: string;
    actorUserId: string;
  }): Promise<{
    availability: PushResult;
    rates: PushResult;
    restrictions: PushResult;
  }> {
    const adapter = this.adapterRegistry.resolve(params.channelCode);
    if (!adapter) {
      return {
        availability: { success: false, errorMessage: `No adapter registered for ${params.channelCode}` },
        rates: { success: false, errorMessage: `No adapter registered for ${params.channelCode}` },
        restrictions: { success: false, errorMessage: `No adapter registered for ${params.channelCode}` },
      };
    }

    const payload = await this.buildAriPayload(params);

    const [availResult, rateResult, restrResult] = await Promise.all([
      adapter.pushAvailability(payload.availability),
      adapter.pushRates(payload.rates),
      adapter.pushRestrictions(payload.restrictions),
    ]);

    return {
      availability: availResult,
      rates: rateResult,
      restrictions: restrResult,
    };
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
