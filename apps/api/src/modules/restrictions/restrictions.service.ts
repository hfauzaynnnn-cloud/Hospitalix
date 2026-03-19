import { Injectable, Optional, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SetRestrictionDto, BulkSetRestrictionDto } from './dto/set-restriction.dto';
import { AriDebounceService } from '../channels/jobs/ari-debounce.service';

@Injectable()
export class RestrictionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly ariDebounce?: AriDebounceService,
  ) {}

  async setRestriction(params: {
    dto: SetRestrictionDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const date = new Date(params.dto.date);

    const restriction = await this.prisma.restriction.upsert({
      where: {
        uq_restriction_plan_type_date: {
          propertyId: params.propertyId,
          ratePlanId: params.dto.ratePlanId ?? '',
          roomTypeId: params.dto.roomTypeId ?? '',
          date,
        },
      },
      update: {
        stopSell: params.dto.stopSell,
        closedToArrival: params.dto.closedToArrival,
        closedToDeparture: params.dto.closedToDeparture,
        minLos: params.dto.minLos ?? null,
        maxLos: params.dto.maxLos ?? null,
      },
      create: {
        propertyId: params.propertyId,
        ratePlanId: params.dto.ratePlanId || null,
        roomTypeId: params.dto.roomTypeId || null,
        date,
        stopSell: params.dto.stopSell ?? false,
        closedToArrival: params.dto.closedToArrival ?? false,
        closedToDeparture: params.dto.closedToDeparture ?? false,
        minLos: params.dto.minLos ?? null,
        maxLos: params.dto.maxLos ?? null,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RESTRICTION_SET',
      entityType: 'restriction',
      entityId: restriction.id,
      afterState: restriction as unknown as Record<string, unknown>,
    });

    // Restriction affects exactly one date — push that date range only.
    if (this.ariDebounce) {
      const dateStr = params.dto.date; // already yyyy-MM-dd
      this.ariDebounce.scheduleAriPush(
        params.propertyId,
        'restriction_change',
        dateStr,
        dateStr,
      );
    }

    return restriction;
  }

  async bulkSetRestrictions(params: {
    dto: BulkSetRestrictionDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const start = new Date(params.dto.startDate);
    const end = new Date(params.dto.endDate);
    if (end < start) {
      throw new BadRequestException({
        code: 'RESTR_001',
        message: 'endDate must be >= startDate',
      });
    }

    // Suppress per-day debounce calls inside setRestriction during the loop.
    // We fire one coalesced event below for the full range.
    const debounce = this.ariDebounce;
    (this as any).ariDebounce = undefined;

    const results: Array<{ id: string; date: Date }> = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const restriction = await this.setRestriction({
        dto: {
          ratePlanId: params.dto.ratePlanId,
          roomTypeId: params.dto.roomTypeId,
          date: cursor.toISOString().substring(0, 10),
          stopSell: params.dto.stopSell,
          closedToArrival: params.dto.closedToArrival,
          closedToDeparture: params.dto.closedToDeparture,
          minLos: params.dto.minLos,
          maxLos: params.dto.maxLos,
        },
        propertyId: params.propertyId,
        actorUserId: params.actorUserId,
      });
      results.push(restriction);
      cursor.setDate(cursor.getDate() + 1);
    }

    // Restore and fire a single coalesced event for the full range.
    (this as any).ariDebounce = debounce;
    if (debounce) {
      debounce.scheduleAriPush(
        params.propertyId,
        'restriction_change',
        params.dto.startDate,
        params.dto.endDate,
      );
    }

    return { count: results.length };
  }

  async getRestrictions(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
    ratePlanId?: string;
    roomTypeId?: string;
  }) {
    return this.prisma.restriction.findMany({
      where: {
        propertyId: params.propertyId,
        date: {
          gte: new Date(params.startDate),
          lte: new Date(params.endDate),
        },
        ...(params.ratePlanId ? { ratePlanId: params.ratePlanId } : {}),
        ...(params.roomTypeId ? { roomTypeId: params.roomTypeId } : {}),
      },
      orderBy: { date: 'asc' },
    });
  }

  /**
   * Validate booking restrictions for a given arrival/departure window.
   * Returns an array of violations (empty = no violations).
   */
  async validateBookingRestrictions(params: {
    propertyId: string;
    ratePlanId?: string;
    roomTypeId?: string;
    arrivalDate: string;
    departureDate: string;
  }): Promise<Array<{ date: string; violation: string }>> {
    const arrival = new Date(params.arrivalDate);
    const departure = new Date(params.departureDate);
    const losNights = Math.round(
      (departure.getTime() - arrival.getTime()) / (1000 * 60 * 60 * 24),
    );

    const restrictions = await this.prisma.restriction.findMany({
      where: {
        propertyId: params.propertyId,
        date: { gte: arrival, lt: departure },
        OR: [
          { ratePlanId: params.ratePlanId ?? null, roomTypeId: params.roomTypeId ?? null },
          { ratePlanId: null, roomTypeId: params.roomTypeId ?? null },
          { ratePlanId: params.ratePlanId ?? null, roomTypeId: null },
          { ratePlanId: null, roomTypeId: null },
        ],
      },
    });

    const violations: Array<{ date: string; violation: string }> = [];

    for (const r of restrictions) {
      const dateStr = r.date.toISOString().substring(0, 10);

      if (r.stopSell) {
        violations.push({ date: dateStr, violation: 'stop_sell' });
      }

      if (r.closedToArrival && r.date.getTime() === arrival.getTime()) {
        violations.push({ date: dateStr, violation: 'closed_to_arrival' });
      }

      if (r.closedToDeparture && r.date.getTime() === departure.getTime()) {
        violations.push({ date: dateStr, violation: 'closed_to_departure' });
      }

      if (r.minLos && losNights < r.minLos) {
        violations.push({
          date: dateStr,
          violation: `min_los_${r.minLos}_nights_required`,
        });
      }

      if (r.maxLos && losNights > r.maxLos) {
        violations.push({
          date: dateStr,
          violation: `max_los_${r.maxLos}_nights_exceeded`,
        });
      }
    }

    return violations;
  }
}
