import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateSeasonalOverrideDto, UpdateSeasonalOverrideDto } from './dto/seasonal-override.dto';
import { CreateLosRuleDto, UpdateLosRuleDto } from './dto/los-rule.dto';
import { CreateOccupancyRuleDto, UpdateOccupancyRuleDto } from './dto/occupancy-rule.dto';
import { CreateRatePackageDto, UpdateRatePackageDto } from './dto/rate-package.dto';
import { UpdateRateStrategyDto } from './dto/pricing-query.dto';

@Injectable()
export class RateManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // Accessor helpers for models not yet in generated Prisma client
  private get seasonalOverrideModel() { return (this.prisma as any).seasonalOverride; }
  private get losRuleModel() { return (this.prisma as any).losRule; }
  private get occupancyRuleModel() { return (this.prisma as any).occupancyRule; }
  private get ratePackageModel() { return (this.prisma as any).ratePackage; }
  private get rateStrategyModel() { return (this.prisma as any).rateStrategy; }

  // ── Seasonal Overrides ──────────────────────────────────

  async createSeasonalOverride(params: {
    dto: CreateSeasonalOverrideDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;
    if (new Date(dto.endDate) < new Date(dto.startDate)) {
      throw new BadRequestException({ code: 'RATE_S01', message: 'endDate must be >= startDate' });
    }

    const record = await this.seasonalOverrideModel.create({
      data: {
        propertyId: params.propertyId,
        name: dto.name,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        ratePlanId: dto.ratePlanId ?? null,
        roomTypeId: dto.roomTypeId ?? null,
        priority: dto.priority,
        overrideType: dto.overrideType,
        value: dto.value,
        isActive: dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'SEASONAL_OVERRIDE_CREATED',
      entityType: 'seasonal_override',
      entityId: record.id,
      afterState: record as any,
    });

    return record;
  }

  async updateSeasonalOverride(params: {
    id: string;
    dto: UpdateSeasonalOverrideDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.seasonalOverrideModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Seasonal override not found');

    const data: any = {};
    if (params.dto.name !== undefined) data.name = params.dto.name;
    if (params.dto.startDate !== undefined) data.startDate = new Date(params.dto.startDate);
    if (params.dto.endDate !== undefined) data.endDate = new Date(params.dto.endDate);
    if (params.dto.priority !== undefined) data.priority = params.dto.priority;
    if (params.dto.overrideType !== undefined) data.overrideType = params.dto.overrideType;
    if (params.dto.value !== undefined) data.value = params.dto.value;
    if (params.dto.isActive !== undefined) data.isActive = params.dto.isActive;

    const updated = await this.seasonalOverrideModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'SEASONAL_OVERRIDE_UPDATED',
      entityType: 'seasonal_override',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteSeasonalOverride(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.seasonalOverrideModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Seasonal override not found');

    await this.seasonalOverrideModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'SEASONAL_OVERRIDE_DELETED',
      entityType: 'seasonal_override',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listSeasonalOverrides(propertyId: string) {
    return this.seasonalOverrideModel.findMany({
      where: { propertyId },
      orderBy: { priority: 'desc' },
    });
  }

  // ── LOS Rules ───────────────────────────────────────────

  async createLosRule(params: {
    dto: CreateLosRuleDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;
    if (dto.maxNights !== undefined && dto.maxNights < dto.minNights) {
      throw new BadRequestException({ code: 'RATE_L01', message: 'maxNights must be >= minNights' });
    }

    const record = await this.losRuleModel.create({
      data: {
        propertyId: params.propertyId,
        ratePlanId: dto.ratePlanId ?? null,
        minNights: dto.minNights,
        maxNights: dto.maxNights ?? null,
        discountType: dto.discountType,
        value: dto.value,
        isActive: dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'LOS_RULE_CREATED',
      entityType: 'los_rule',
      entityId: record.id,
      afterState: record as any,
    });

    return record;
  }

  async updateLosRule(params: {
    id: string;
    dto: UpdateLosRuleDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.losRuleModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('LOS rule not found');

    const data: any = {};
    if (params.dto.minNights !== undefined) data.minNights = params.dto.minNights;
    if (params.dto.maxNights !== undefined) data.maxNights = params.dto.maxNights;
    if (params.dto.discountType !== undefined) data.discountType = params.dto.discountType;
    if (params.dto.value !== undefined) data.value = params.dto.value;
    if (params.dto.isActive !== undefined) data.isActive = params.dto.isActive;

    const updated = await this.losRuleModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'LOS_RULE_UPDATED',
      entityType: 'los_rule',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteLosRule(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.losRuleModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('LOS rule not found');

    await this.losRuleModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'LOS_RULE_DELETED',
      entityType: 'los_rule',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listLosRules(propertyId: string) {
    return this.losRuleModel.findMany({
      where: { propertyId },
      orderBy: { minNights: 'asc' },
    });
  }

  // ── Occupancy Rules ─────────────────────────────────────

  async createOccupancyRule(params: {
    dto: CreateOccupancyRuleDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const record = await this.occupancyRuleModel.create({
      data: {
        propertyId: params.propertyId,
        roomTypeId: params.dto.roomTypeId ?? null,
        thresholdPct: params.dto.thresholdPct,
        adjustmentPct: params.dto.adjustmentPct,
        isActive: params.dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'OCCUPANCY_RULE_CREATED',
      entityType: 'occupancy_rule',
      entityId: record.id,
      afterState: record as any,
    });

    return record;
  }

  async updateOccupancyRule(params: {
    id: string;
    dto: UpdateOccupancyRuleDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.occupancyRuleModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Occupancy rule not found');

    const data: any = {};
    if (params.dto.thresholdPct !== undefined) data.thresholdPct = params.dto.thresholdPct;
    if (params.dto.adjustmentPct !== undefined) data.adjustmentPct = params.dto.adjustmentPct;
    if (params.dto.isActive !== undefined) data.isActive = params.dto.isActive;

    const updated = await this.occupancyRuleModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'OCCUPANCY_RULE_UPDATED',
      entityType: 'occupancy_rule',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteOccupancyRule(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.occupancyRuleModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Occupancy rule not found');

    await this.occupancyRuleModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'OCCUPANCY_RULE_DELETED',
      entityType: 'occupancy_rule',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listOccupancyRules(propertyId: string) {
    return this.occupancyRuleModel.findMany({
      where: { propertyId },
      orderBy: { thresholdPct: 'desc' },
    });
  }

  // ── Rate Packages ───────────────────────────────────────

  async createRatePackage(params: {
    dto: CreateRatePackageDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const record = await this.ratePackageModel.create({
      data: {
        propertyId: params.propertyId,
        code: params.dto.code,
        name: params.dto.name,
        description: params.dto.description ?? null,
        calcMode: params.dto.calcMode,
        amount: params.dto.amount,
        isActive: params.dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_PACKAGE_CREATED',
      entityType: 'rate_package',
      entityId: record.id,
      afterState: record as any,
    });

    return record;
  }

  async updateRatePackage(params: {
    id: string;
    dto: UpdateRatePackageDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.ratePackageModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Rate package not found');

    const data: any = {};
    if (params.dto.name !== undefined) data.name = params.dto.name;
    if (params.dto.description !== undefined) data.description = params.dto.description;
    if (params.dto.calcMode !== undefined) data.calcMode = params.dto.calcMode;
    if (params.dto.amount !== undefined) data.amount = params.dto.amount;
    if (params.dto.isActive !== undefined) data.isActive = params.dto.isActive;

    const updated = await this.ratePackageModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_PACKAGE_UPDATED',
      entityType: 'rate_package',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteRatePackage(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.ratePackageModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Rate package not found');

    await this.ratePackageModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_PACKAGE_DELETED',
      entityType: 'rate_package',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listRatePackages(propertyId: string) {
    return this.ratePackageModel.findMany({
      where: { propertyId },
      orderBy: { code: 'asc' },
    });
  }

  // ── Rate Strategy ───────────────────────────────────────

  async getRateStrategy(propertyId: string) {
    const strat = await this.rateStrategyModel.findUnique?.({ where: { propertyId } })
      .catch(() => null);
    return strat ?? {
      propertyId,
      seasonalOverridesEnabled: true,
      losPricingEnabled: true,
      occupancyPricingEnabled: true,
      packagePricingEnabled: true,
      derivedRatePlansEnabled: true,
    };
  }

  async updateRateStrategy(params: {
    dto: UpdateRateStrategyDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const before = await this.getRateStrategy(params.propertyId);

    const updated = await this.rateStrategyModel.upsert({
      where: { propertyId: params.propertyId },
      update: {
        ...(params.dto.seasonalOverridesEnabled !== undefined && { seasonalOverridesEnabled: params.dto.seasonalOverridesEnabled }),
        ...(params.dto.losPricingEnabled !== undefined && { losPricingEnabled: params.dto.losPricingEnabled }),
        ...(params.dto.occupancyPricingEnabled !== undefined && { occupancyPricingEnabled: params.dto.occupancyPricingEnabled }),
        ...(params.dto.packagePricingEnabled !== undefined && { packagePricingEnabled: params.dto.packagePricingEnabled }),
        ...(params.dto.derivedRatePlansEnabled !== undefined && { derivedRatePlansEnabled: params.dto.derivedRatePlansEnabled }),
      },
      create: {
        propertyId: params.propertyId,
        seasonalOverridesEnabled: params.dto.seasonalOverridesEnabled ?? true,
        losPricingEnabled: params.dto.losPricingEnabled ?? true,
        occupancyPricingEnabled: params.dto.occupancyPricingEnabled ?? true,
        packagePricingEnabled: params.dto.packagePricingEnabled ?? true,
        derivedRatePlansEnabled: params.dto.derivedRatePlansEnabled ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RATE_STRATEGY_UPDATED',
      entityType: 'rate_strategy',
      entityId: params.propertyId,
      beforeState: before as any,
      afterState: updated as any,
    });

    return updated;
  }
}
