import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// ── Result types ──────────────────────────────────────────

export interface NightlyBreakdown {
  date: string;
  baseRate: number;
  seasonalAdjustment: number;
  seasonalOverrideName?: string;
  losAdjustment: number;
  occupancyAdjustment: number;
  occupancyPct?: number;
  derivedAdjustment: number;
  effectiveRate: number;
  explanation: string[];
}

export interface PackageLine {
  packageId: string;
  packageCode: string;
  packageName: string;
  calcMode: string;
  unitAmount: number;
  totalAmount: number;
  explanation: string;
}

export interface PricingResult {
  ratePlanId: string;
  ratePlanCode: string;
  ratePlanName: string;
  roomTypeId: string;
  arrivalDate: string;
  departureDate: string;
  nights: number;
  adults: number;
  children: number;
  nightlyBreakdown: NightlyBreakdown[];
  roomSubtotal: number;
  packages: PackageLine[];
  packagesSubtotal: number;
  total: number;
  currency: string;
  appliedRules: string[];
  strategy: Record<string, boolean>;
}

export interface PricingRequest {
  propertyId: string;
  ratePlanId: string;
  roomTypeId: string;
  arrivalDate: string;
  departureDate: string;
  adults: number;
  children: number;
  packageCodes?: string[];
}

// ── Rounding: banker's rounding to 2 decimal places ──────
function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

@Injectable()
export class PricingEngineService {
  private readonly logger = new Logger(PricingEngineService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Accessor helpers for models not yet in generated client
  private get seasonalOverrideModel() { return (this.prisma as any).seasonalOverride; }
  private get losRuleModel() { return (this.prisma as any).losRule; }
  private get occupancyRuleModel() { return (this.prisma as any).occupancyRule; }
  private get ratePackageModel() { return (this.prisma as any).ratePackage; }
  private get rateStrategyModel() { return (this.prisma as any).rateStrategy; }

  async calculatePricing(req: PricingRequest): Promise<PricingResult> {
    const nights = this.countNights(req.arrivalDate, req.departureDate);
    if (nights <= 0) {
      throw new Error('departureDate must be after arrivalDate');
    }

    // Load strategy (defaults: all enabled)
    const strategy = await this.loadStrategy(req.propertyId);

    // Load rate plan
    const ratePlan = await this.prisma.ratePlan.findFirst({
      where: { id: req.ratePlanId, propertyId: req.propertyId },
      include: { derivedFromPlan: true },
    });
    if (!ratePlan) throw new Error('Rate plan not found');

    // Load room type
    const roomType = await this.prisma.roomType.findFirst({
      where: { id: req.roomTypeId, propertyId: req.propertyId },
    });
    if (!roomType) throw new Error('Room type not found');

    // Resolve base rate (handles derived chain)
    const baseRateResult = await this.resolveBaseRate(
      req.propertyId,
      req.ratePlanId,
      req.roomTypeId,
      strategy.derivedRatePlansEnabled,
    );

    // Load applicable seasonal overrides
    const seasonalOverrides = strategy.seasonalOverridesEnabled
      ? await this.loadSeasonalOverrides(req.propertyId, req.arrivalDate, req.departureDate, req.ratePlanId, req.roomTypeId)
      : [];

    // Load applicable LOS rules
    const losRule = strategy.losPricingEnabled
      ? await this.findLosRule(req.propertyId, req.ratePlanId, nights)
      : null;

    // Load occupancy rules
    const occupancyRules = strategy.occupancyPricingEnabled
      ? await this.loadOccupancyRules(req.propertyId, req.roomTypeId)
      : [];

    // Generate nightly breakdown
    const nightlyBreakdown: NightlyBreakdown[] = [];
    const appliedRules: Set<string> = new Set();
    const cursor = new Date(req.arrivalDate);

    if (baseRateResult.source !== 'rate_plan') {
      appliedRules.add(`base_rate:${baseRateResult.source}`);
    }

    for (let i = 0; i < nights; i++) {
      const dateStr = cursor.toISOString().substring(0, 10);
      const explanation: string[] = [];
      let baseRate = baseRateResult.amount;
      explanation.push(`Base rate: ${baseRate.toFixed(2)} (source: ${baseRateResult.source})`);

      // 1. Derived adjustment (already folded into baseRate if applicable)
      let derivedAdj = 0;
      if (baseRateResult.derivedAdjustment !== 0) {
        derivedAdj = baseRateResult.derivedAdjustment;
        explanation.push(`Derived adjustment: ${derivedAdj >= 0 ? '+' : ''}${derivedAdj.toFixed(2)}`);
        appliedRules.add('derived_rate');
      }

      // 2. Seasonal override (highest priority for this date)
      let seasonalAdj = 0;
      let seasonalName: string | undefined;
      const applicableSeasonal = seasonalOverrides
        .filter((s: any) => {
          const sd = new Date(s.startDate).getTime();
          const ed = new Date(s.endDate).getTime();
          const cd = cursor.getTime();
          return cd >= sd && cd <= ed;
        })
        .sort((a: any, b: any) => b.priority - a.priority);

      if (applicableSeasonal.length > 0) {
        const best = applicableSeasonal[0];
        seasonalName = best.name;
        if (best.overrideType === 'fixed') {
          seasonalAdj = Number(best.value) - baseRate;
          explanation.push(`Seasonal "${best.name}" (fixed): rate set to ${Number(best.value).toFixed(2)}`);
        } else if (best.overrideType === 'percentage') {
          seasonalAdj = round2(baseRate * Number(best.value) / 100);
          explanation.push(`Seasonal "${best.name}" (pct): ${Number(best.value)}% = ${seasonalAdj >= 0 ? '+' : ''}${seasonalAdj.toFixed(2)}`);
        } else if (best.overrideType === 'amount_adjustment') {
          seasonalAdj = Number(best.value);
          explanation.push(`Seasonal "${best.name}" (amount): ${seasonalAdj >= 0 ? '+' : ''}${seasonalAdj.toFixed(2)}`);
        }
        appliedRules.add(`seasonal:${best.name}`);
      }

      // 3. LOS adjustment
      let losAdj = 0;
      if (losRule) {
        if (losRule.discountType === 'percentage') {
          losAdj = round2(-(baseRate + seasonalAdj) * Number(losRule.value) / 100);
          explanation.push(`LOS discount (${losRule.minNights}${losRule.maxNights ? '-' + losRule.maxNights : '+'} nights, ${Number(losRule.value)}%): ${losAdj.toFixed(2)}`);
        } else {
          // fixed_nightly: value is the new nightly rate
          losAdj = Number(losRule.value) - (baseRate + seasonalAdj);
          explanation.push(`LOS fixed nightly (${losRule.minNights}${losRule.maxNights ? '-' + losRule.maxNights : '+'} nights): rate set to ${Number(losRule.value).toFixed(2)}`);
        }
        appliedRules.add(`los:${losRule.minNights}-${losRule.maxNights ?? '+'}`);
      }

      // 4. Occupancy-based dynamic pricing
      let occAdj = 0;
      let occPct: number | undefined;
      if (occupancyRules.length > 0) {
        const occResult = await this.calculateOccupancyAdjustment(
          req.propertyId,
          req.roomTypeId,
          cursor,
          baseRate + seasonalAdj + losAdj,
          occupancyRules,
        );
        occAdj = occResult.adjustment;
        occPct = occResult.occupancyPct;
        if (occAdj !== 0) {
          explanation.push(`Occupancy (${occPct}%): ${occAdj >= 0 ? '+' : ''}${occAdj.toFixed(2)}`);
          appliedRules.add(`occupancy:${occResult.thresholdUsed}%`);
        }
      }

      // Effective rate for this night (guardrail: minimum 0)
      const effective = round2(Math.max(0, baseRate + seasonalAdj + losAdj + occAdj));
      explanation.push(`Effective nightly rate: ${effective.toFixed(2)}`);

      nightlyBreakdown.push({
        date: dateStr,
        baseRate: round2(baseRate),
        seasonalAdjustment: round2(seasonalAdj),
        seasonalOverrideName: seasonalName,
        losAdjustment: round2(losAdj),
        occupancyAdjustment: round2(occAdj),
        occupancyPct: occPct,
        derivedAdjustment: round2(derivedAdj),
        effectiveRate: effective,
        explanation,
      });

      cursor.setDate(cursor.getDate() + 1);
    }

    const roomSubtotal = round2(nightlyBreakdown.reduce((s, n) => s + n.effectiveRate, 0));

    // 5. Packages / add-ons
    const packages: PackageLine[] = [];
    if (strategy.packagePricingEnabled && req.packageCodes?.length) {
      for (const code of req.packageCodes) {
        const pkg = await this.ratePackageModel.findFirst({
          where: { propertyId: req.propertyId, code, isActive: true },
        });
        if (!pkg) continue;

        const pkgAmount = Number(pkg.amount);
        let total: number;
        let explanation: string;

        switch (pkg.calcMode) {
          case 'per_stay':
            total = round2(pkgAmount);
            explanation = `${pkg.name}: ${pkgAmount.toFixed(2)} per stay`;
            break;
          case 'per_night':
            total = round2(pkgAmount * nights);
            explanation = `${pkg.name}: ${pkgAmount.toFixed(2)} × ${nights} nights = ${(pkgAmount * nights).toFixed(2)}`;
            break;
          case 'per_person':
            total = round2(pkgAmount * (req.adults + req.children));
            explanation = `${pkg.name}: ${pkgAmount.toFixed(2)} × ${req.adults + req.children} persons = ${total.toFixed(2)}`;
            break;
          case 'per_person_per_night':
            total = round2(pkgAmount * (req.adults + req.children) * nights);
            explanation = `${pkg.name}: ${pkgAmount.toFixed(2)} × ${req.adults + req.children} persons × ${nights} nights = ${total.toFixed(2)}`;
            break;
          default:
            total = round2(pkgAmount);
            explanation = `${pkg.name}: ${pkgAmount.toFixed(2)}`;
        }

        packages.push({
          packageId: pkg.id,
          packageCode: pkg.code,
          packageName: pkg.name,
          calcMode: pkg.calcMode,
          unitAmount: round2(pkgAmount),
          totalAmount: total,
          explanation,
        });
        appliedRules.add(`package:${pkg.code}`);
      }
    }

    const packagesSubtotal = round2(packages.reduce((s, p) => s + p.totalAmount, 0));

    return {
      ratePlanId: ratePlan.id,
      ratePlanCode: ratePlan.code,
      ratePlanName: ratePlan.name,
      roomTypeId: roomType.id,
      arrivalDate: req.arrivalDate,
      departureDate: req.departureDate,
      nights,
      adults: req.adults,
      children: req.children,
      nightlyBreakdown,
      roomSubtotal,
      packages,
      packagesSubtotal,
      total: round2(roomSubtotal + packagesSubtotal),
      currency: 'USD',
      appliedRules: Array.from(appliedRules),
      strategy: {
        seasonalOverridesEnabled: strategy.seasonalOverridesEnabled,
        losPricingEnabled: strategy.losPricingEnabled,
        occupancyPricingEnabled: strategy.occupancyPricingEnabled,
        packagePricingEnabled: strategy.packagePricingEnabled,
        derivedRatePlansEnabled: strategy.derivedRatePlansEnabled,
      },
    };
  }

  // ── Helpers ─────────────────────────────────────────────

  private countNights(arrival: string, departure: string): number {
    const a = new Date(arrival);
    const d = new Date(departure);
    return Math.round((d.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
  }

  private async loadStrategy(propertyId: string) {
    const strat = await this.rateStrategyModel.findUnique?.({ where: { propertyId } })
      .catch(() => null);
    return {
      seasonalOverridesEnabled: strat?.seasonalOverridesEnabled ?? true,
      losPricingEnabled: strat?.losPricingEnabled ?? true,
      occupancyPricingEnabled: strat?.occupancyPricingEnabled ?? true,
      packagePricingEnabled: strat?.packagePricingEnabled ?? true,
      derivedRatePlansEnabled: strat?.derivedRatePlansEnabled ?? true,
    };
  }

  private async resolveBaseRate(
    propertyId: string,
    ratePlanId: string,
    roomTypeId: string,
    derivedEnabled: boolean,
    depth = 0,
  ): Promise<{ amount: number; source: string; derivedAdjustment: number }> {
    if (depth > 10) {
      throw new Error('Circular derived rate plan inheritance detected');
    }

    const ratePlan = await this.prisma.ratePlan.findUnique({
      where: { id: ratePlanId },
    });
    if (!ratePlan) throw new Error('Rate plan not found');

    // Check for derived plan
    if (derivedEnabled && ratePlan.derivedFromPlanId) {
      const parentResult = await this.resolveBaseRate(
        propertyId,
        ratePlan.derivedFromPlanId,
        roomTypeId,
        derivedEnabled,
        depth + 1,
      );

      let adjusted = parentResult.amount;
      let derivedAdj = 0;
      if (ratePlan.derivedAdjustmentPct) {
        derivedAdj += round2(parentResult.amount * Number(ratePlan.derivedAdjustmentPct) / 100);
      }
      if (ratePlan.derivedAdjustmentAbs) {
        derivedAdj += Number(ratePlan.derivedAdjustmentAbs);
      }
      adjusted = round2(adjusted + derivedAdj);
      return { amount: adjusted, source: 'derived', derivedAdjustment: derivedAdj };
    }

    // Base rate from rate plan
    const planRate = await this.prisma.ratePlanRate.findUnique({
      where: {
        uq_rate_plan_room_type: { ratePlanId, roomTypeId },
      },
    });
    if (planRate) {
      return { amount: Number(planRate.amount), source: 'rate_plan', derivedAdjustment: 0 };
    }

    // Fallback: room type base rate
    const roomType = await this.prisma.roomType.findUnique({ where: { id: roomTypeId } });
    if (!roomType) throw new Error('Room type not found');
    return { amount: Number(roomType.baseRate), source: 'room_type_base', derivedAdjustment: 0 };
  }

  private async loadSeasonalOverrides(
    propertyId: string,
    arrivalDate: string,
    departureDate: string,
    ratePlanId: string,
    roomTypeId: string,
  ) {
    const arrival = new Date(arrivalDate);
    const departure = new Date(departureDate);

    const overrides = await this.seasonalOverrideModel.findMany({
      where: {
        propertyId,
        isActive: true,
        startDate: { lte: departure },
        endDate: { gte: arrival },
        OR: [
          { ratePlanId: null, roomTypeId: null },
          { ratePlanId, roomTypeId: null },
          { ratePlanId: null, roomTypeId },
          { ratePlanId, roomTypeId },
        ],
      },
      orderBy: { priority: 'desc' },
    });

    return overrides;
  }

  private async findLosRule(
    propertyId: string,
    ratePlanId: string,
    nights: number,
  ) {
    // Find rules matching this stay length, prefer plan-specific over global
    const rules = await this.losRuleModel.findMany({
      where: {
        propertyId,
        isActive: true,
        minNights: { lte: nights },
        OR: [
          { ratePlanId: null },
          { ratePlanId },
        ],
      },
      orderBy: [{ minNights: 'desc' }],
    });

    // Filter by maxNights and prefer plan-specific
    const matching = rules.filter((r: any) =>
      r.maxNights === null || nights <= r.maxNights,
    );

    // Prefer plan-specific over global
    const planSpecific = matching.find((r: any) => r.ratePlanId === ratePlanId);
    if (planSpecific) return planSpecific;
    return matching.find((r: any) => r.ratePlanId === null) ?? null;
  }

  private async loadOccupancyRules(propertyId: string, roomTypeId: string) {
    const rules = await this.occupancyRuleModel.findMany({
      where: {
        propertyId,
        isActive: true,
        OR: [
          { roomTypeId: null },
          { roomTypeId },
        ],
      },
      orderBy: { thresholdPct: 'desc' },
    });
    return rules;
  }

  private async calculateOccupancyAdjustment(
    propertyId: string,
    roomTypeId: string,
    date: Date,
    currentRate: number,
    rules: any[],
  ): Promise<{ adjustment: number; occupancyPct: number; thresholdUsed: number }> {
    // Calculate occupancy for this date
    const totalRooms = await this.prisma.room.count({
      where: { propertyId, roomTypeId, isActive: true },
    });
    if (totalRooms === 0) {
      return { adjustment: 0, occupancyPct: 0, thresholdUsed: 0 };
    }

    const occupied = await this.prisma.reservationRoom.count({
      where: {
        roomTypeId,
        reservation: {
          propertyId,
          status: { in: ['confirmed', 'checked_in'] },
          arrivalDate: { lte: date },
          departureDate: { gt: date },
        },
      },
    });

    const occupancyPct = Math.round((occupied / totalRooms) * 100);

    // Find the highest threshold that is met
    const applicableRule = rules.find((r: any) => occupancyPct >= r.thresholdPct);
    if (!applicableRule) {
      return { adjustment: 0, occupancyPct, thresholdUsed: 0 };
    }

    const adjPct = Number(applicableRule.adjustmentPct);
    const adjustment = round2(currentRate * adjPct / 100);

    // Guardrail: never let adjustment make rate negative
    if (currentRate + adjustment < 0) {
      return { adjustment: round2(-currentRate), occupancyPct, thresholdUsed: applicableRule.thresholdPct };
    }

    return { adjustment, occupancyPct, thresholdUsed: applicableRule.thresholdPct };
  }
}
