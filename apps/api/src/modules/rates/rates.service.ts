import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateRatePlanDto } from './dto/create-rate-plan.dto';
import {
  SetRatePlanRateDto,
  SetRateOverrideDto,
  BulkRateOverrideDto,
} from './dto/set-rate.dto';
import {
  AriDebounceService,
  DEFAULT_ARI_FUTURE_DAYS,
} from '../channels/jobs/ari-debounce.service';

@Injectable()
export class RatesService {
  private readonly logger = new Logger(RatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly ariDebounce?: AriDebounceService,
  ) {}

  // ── Rate Plans ──────────────────────────────────────────────

  async createRatePlan(params: {
    dto: CreateRatePlanDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.prisma.ratePlan.findUnique({
      where: {
        uq_rate_plan_property_code: {
          propertyId: params.propertyId,
          code: params.dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException({
        code: 'RATE_001',
        message: `Rate plan code '${params.dto.code}' already exists`,
      });
    }

    if (params.dto.derivedFromPlanId) {
      const parent = await this.prisma.ratePlan.findFirst({
        where: { id: params.dto.derivedFromPlanId, propertyId: params.propertyId },
      });
      if (!parent) {
        throw new NotFoundException('Derived-from rate plan not found');
      }
    }

    const ratePlan = await this.prisma.ratePlan.create({
      data: {
        propertyId: params.propertyId,
        code: params.dto.code,
        name: params.dto.name,
        description: params.dto.description,
        mealPlan: params.dto.mealPlan,
        isActive: params.dto.isActive ?? true,
        isChannelPublishable: params.dto.isChannelPublishable ?? false,
        cancellationPolicy: (params.dto.cancellationPolicy as any) ?? undefined,
        derivedFromPlanId: params.dto.derivedFromPlanId,
        derivedAdjustmentPct: params.dto.derivedAdjustmentPct,
        derivedAdjustmentAbs: params.dto.derivedAdjustmentAbs,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_PLAN_CREATED',
      entityType: 'rate_plan',
      entityId: ratePlan.id,
      afterState: ratePlan as unknown as Record<string, unknown>,
    });

    return ratePlan;
  }

  async listRatePlans(propertyId: string) {
    return this.prisma.ratePlan.findMany({
      where: { propertyId },
      include: {
        rates: { include: { roomType: { select: { id: true, code: true, name: true } } } },
        derivedFromPlan: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getRatePlan(id: string, propertyId: string) {
    const rp = await this.prisma.ratePlan.findFirst({
      where: { id, propertyId },
      include: {
        rates: { include: { roomType: { select: { id: true, code: true, name: true } } } },
        derivedFromPlan: { select: { id: true, code: true, name: true } },
        derivedPlans: { select: { id: true, code: true, name: true } },
      },
    });
    if (!rp) throw new NotFoundException('Rate plan not found');
    return rp;
  }

  // ── Rate Plan Rates (base rate per room type) ──────────────

  async setRatePlanRate(params: {
    dto: SetRatePlanRateDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const ratePlan = await this.prisma.ratePlan.findFirst({
      where: { id: params.dto.ratePlanId, propertyId: params.propertyId },
    });
    if (!ratePlan) throw new NotFoundException('Rate plan not found');

    const roomType = await this.prisma.roomType.findFirst({
      where: { id: params.dto.roomTypeId, propertyId: params.propertyId },
    });
    if (!roomType) throw new NotFoundException('Room type not found');

    const rate = await this.prisma.ratePlanRate.upsert({
      where: {
        uq_rate_plan_room_type: {
          ratePlanId: params.dto.ratePlanId,
          roomTypeId: params.dto.roomTypeId,
        },
      },
      update: {
        amount: params.dto.amount,
        currency: params.dto.currency ?? 'USD',
      },
      create: {
        ratePlanId: params.dto.ratePlanId,
        roomTypeId: params.dto.roomTypeId,
        amount: params.dto.amount,
        currency: params.dto.currency ?? 'USD',
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_PLAN_RATE_SET',
      entityType: 'rate_plan_rate',
      entityId: rate.id,
      afterState: rate as unknown as Record<string, unknown>,
    });

    // Base-rate change affects all future sell dates — push the configured horizon.
    if (this.ariDebounce) {
      const today = new Date();
      const startDate = today.toISOString().substring(0, 10);
      const horizon = this.ariDebounce.futureDays ?? DEFAULT_ARI_FUTURE_DAYS;
      const endDate = new Date(
        today.getTime() + horizon * 24 * 60 * 60 * 1000,
      )
        .toISOString()
        .substring(0, 10);
      this.ariDebounce.scheduleAriPush(
        params.propertyId,
        'rate_change',
        startDate,
        endDate,
      );
    }

    return rate;
  }

  // ── Rate Overrides (date-specific / seasonal) ──────────────

  async setRateOverride(params: {
    dto: SetRateOverrideDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const override = await this.prisma.rateOverride.upsert({
      where: {
        uq_rate_override_plan_type_date: {
          ratePlanId: params.dto.ratePlanId,
          roomTypeId: params.dto.roomTypeId,
          date: new Date(params.dto.date),
        },
      },
      update: {
        amount: params.dto.amount,
        reason: params.dto.reason,
      },
      create: {
        propertyId: params.propertyId,
        ratePlanId: params.dto.ratePlanId,
        roomTypeId: params.dto.roomTypeId,
        date: new Date(params.dto.date),
        amount: params.dto.amount,
        reason: params.dto.reason,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_OVERRIDE_SET',
      entityType: 'rate_override',
      entityId: override.id,
      afterState: override as unknown as Record<string, unknown>,
    });

    // Override affects exactly one date — push that date range only.
    if (this.ariDebounce) {
      const dateStr = params.dto.date; // already yyyy-MM-dd
      this.ariDebounce.scheduleAriPush(
        params.propertyId,
        'rate_change',
        dateStr,
        dateStr,
      );
    }

    return override;
  }

  async bulkSetRateOverrides(params: {
    dto: BulkRateOverrideDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const start = new Date(params.dto.startDate);
    const end = new Date(params.dto.endDate);
    if (end < start) {
      throw new BadRequestException({
        code: 'RATE_002',
        message: 'endDate must be >= startDate',
      });
    }

    // Temporarily suppress per-day debounce calls inside setRateOverride
    // by detaching ariDebounce during the loop. We fire one coalesced event below.
    const debounce = this.ariDebounce;
    (this as any).ariDebounce = undefined;

    const overrides: Array<{ id: string; date: Date; amount: unknown }> = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const override = await this.setRateOverride({
        dto: {
          ratePlanId: params.dto.ratePlanId,
          roomTypeId: params.dto.roomTypeId,
          date: cursor.toISOString().substring(0, 10),
          amount: params.dto.amount,
          reason: params.dto.reason,
        },
        propertyId: params.propertyId,
        actorUserId: params.actorUserId,
      });
      overrides.push(override);
      cursor.setDate(cursor.getDate() + 1);
    }

    // Restore and fire a single coalesced event for the full range.
    (this as any).ariDebounce = debounce;
    if (debounce) {
      debounce.scheduleAriPush(
        params.propertyId,
        'rate_change',
        params.dto.startDate,
        params.dto.endDate,
      );
    }

    return { count: overrides.length, overrides };
  }

  // ── Rate Calculation Engine ─────────────────────────────────

  /**
   * Calculates the effective rate for a room type on a specific date.
   *
   * Precedence:
   * 1. Manual Override (date-specific) — highest priority
   * 2. Derived Rate (percentage/absolute adjustment from parent plan)
   * 3. Rate Plan Rate (base rate per room-type per plan)
   * 4. Room Type base rate (fallback)
   *
   * Occupancy adjustments are applied on top.
   */
  async calculateRate(params: {
    propertyId: string;
    ratePlanId: string;
    roomTypeId: string;
    date: Date;
    adults: number;
    children: number;
  }): Promise<{ amount: number; source: string }> {
    // 1. Check for override
    const override = await this.prisma.rateOverride.findUnique({
      where: {
        uq_rate_override_plan_type_date: {
          ratePlanId: params.ratePlanId,
          roomTypeId: params.roomTypeId,
          date: params.date,
        },
      },
    });
    if (override) {
      const base = Number(override.amount);
      const occ = await this.occupancyAdjustment(params.roomTypeId, params.adults, params.children);
      return { amount: base + occ, source: 'override' };
    }

    // 2. Check derived rate plan
    const ratePlan = await this.prisma.ratePlan.findUnique({
      where: { id: params.ratePlanId },
      include: { derivedFromPlan: true },
    });
    if (ratePlan?.derivedFromPlanId) {
      const parentRate = await this.calculateRate({
        ...params,
        ratePlanId: ratePlan.derivedFromPlanId,
      });
      let adjusted = parentRate.amount;
      if (ratePlan.derivedAdjustmentPct) {
        adjusted += parentRate.amount * (Number(ratePlan.derivedAdjustmentPct) / 100);
      }
      if (ratePlan.derivedAdjustmentAbs) {
        adjusted += Number(ratePlan.derivedAdjustmentAbs);
      }
      return { amount: Math.round(adjusted * 100) / 100, source: 'derived' };
    }

    // 3. Rate plan rate (base rate per room type)
    const planRate = await this.prisma.ratePlanRate.findUnique({
      where: {
        uq_rate_plan_room_type: {
          ratePlanId: params.ratePlanId,
          roomTypeId: params.roomTypeId,
        },
      },
    });
    if (planRate) {
      const base = Number(planRate.amount);
      const occ = await this.occupancyAdjustment(params.roomTypeId, params.adults, params.children);
      return { amount: base + occ, source: 'rate_plan' };
    }

    // 4. Fallback to room type base rate
    const roomType = await this.prisma.roomType.findUnique({
      where: { id: params.roomTypeId },
    });
    if (!roomType) throw new NotFoundException('Room type not found');

    const base = Number(roomType.baseRate);
    const occ = await this.occupancyAdjustment(params.roomTypeId, params.adults, params.children);
    return { amount: base + occ, source: 'room_type_base' };
  }

  /**
   * Calculates occupancy-based pricing adjustment.
   * Extra adults/children above baseOccupancy get surcharges.
   */
  private async occupancyAdjustment(
    roomTypeId: string,
    adults: number,
    children: number,
  ): Promise<number> {
    const rt = await this.prisma.roomType.findUnique({
      where: { id: roomTypeId },
      select: { baseOccupancy: true, extraAdultRate: true, extraChildRate: true },
    });
    if (!rt) return 0;

    let adjustment = 0;
    const totalGuests = adults + children;
    if (totalGuests > rt.baseOccupancy) {
      const extraAdults = Math.max(0, adults - rt.baseOccupancy);
      const extraChildren = Math.max(0, children);
      if (extraAdults > 0) {
        adjustment += extraAdults * Number(rt.extraAdultRate);
      }
      if (extraAdults === 0 && totalGuests > rt.baseOccupancy) {
        // all extras are children
        const extraOccupants = totalGuests - rt.baseOccupancy;
        adjustment += extraOccupants * Number(rt.extraChildRate);
      } else if (extraAdults > 0) {
        adjustment += extraChildren * Number(rt.extraChildRate);
      }
    }
    return adjustment;
  }

  // ── Rate Calendar ─────────────────────────────────────────

  async getRateCalendar(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
    ratePlanId?: string;
    roomTypeId?: string;
  }) {
    const start = new Date(params.startDate);
    const end = new Date(params.endDate);

    const ratePlans = params.ratePlanId
      ? [await this.prisma.ratePlan.findFirst({ where: { id: params.ratePlanId, propertyId: params.propertyId } })]
      : await this.prisma.ratePlan.findMany({ where: { propertyId: params.propertyId, isActive: true } });

    const roomTypes = params.roomTypeId
      ? [await this.prisma.roomType.findFirst({ where: { id: params.roomTypeId, propertyId: params.propertyId } })]
      : await this.prisma.roomType.findMany({ where: { propertyId: params.propertyId, isActive: true } });

    const calendar: Array<{
      ratePlanId: string;
      ratePlanCode: string;
      roomTypeId: string;
      roomTypeCode: string;
      date: string;
      amount: number;
      source: string;
    }> = [];

    for (const rp of ratePlans) {
      if (!rp) continue;
      for (const rt of roomTypes) {
        if (!rt) continue;
        const cursor = new Date(start);
        while (cursor <= end) {
          const result = await this.calculateRate({
            propertyId: params.propertyId,
            ratePlanId: rp.id,
            roomTypeId: rt.id,
            date: new Date(cursor),
            adults: rt.baseOccupancy,
            children: 0,
          });
          calendar.push({
            ratePlanId: rp.id,
            ratePlanCode: rp.code,
            roomTypeId: rt.id,
            roomTypeCode: rt.code,
            date: cursor.toISOString().substring(0, 10),
            amount: result.amount,
            source: result.source,
          });
          cursor.setDate(cursor.getDate() + 1);
        }
      }
    }

    return calendar;
  }
}
