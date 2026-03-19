import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PricingEngineService } from './pricing-engine.service';
import { RateManagementService } from './rate-management.service';
import { CreateSeasonalOverrideDto, UpdateSeasonalOverrideDto } from './dto/seasonal-override.dto';
import { CreateLosRuleDto, UpdateLosRuleDto } from './dto/los-rule.dto';
import { CreateOccupancyRuleDto, UpdateOccupancyRuleDto } from './dto/occupancy-rule.dto';
import { CreateRatePackageDto, UpdateRatePackageDto } from './dto/rate-package.dto';
import {
  PricingQueryDto,
  RateComparisonQueryDto,
  UpdateRateStrategyDto,
} from './dto/pricing-query.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('rate-engine')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('rate-engine')
export class RateEngineController {
  constructor(
    private readonly pricingEngine: PricingEngineService,
    private readonly management: RateManagementService,
    private readonly prisma: PrismaService,
  ) {}

  // ── Pricing / Comparison ────────────────────────────────

  @Post('pricing/quote')
  @RequiresPermissions('rateplan.view')
  async getQuote(
    @Body() dto: PricingQueryDto,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.pricingEngine.calculatePricing({
      propertyId: tenant.propertyId,
      ratePlanId: dto.ratePlanId,
      roomTypeId: dto.roomTypeId,
      arrivalDate: dto.arrivalDate,
      departureDate: dto.departureDate,
      adults: dto.adults,
      children: dto.children ?? 0,
      packageCodes: dto.packageCodes,
    });
  }

  @Post('pricing/compare')
  @RequiresPermissions('rateplan.view')
  async compareRates(
    @Body() dto: RateComparisonQueryDto,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    const ratePlans = await this.prisma.ratePlan.findMany({
      where: { propertyId: tenant.propertyId, isActive: true },
    });

    const results: Awaited<ReturnType<PricingEngineService['calculatePricing']>>[] = [];
    for (const rp of ratePlans) {
      try {
        const result = await this.pricingEngine.calculatePricing({
          propertyId: tenant.propertyId,
          ratePlanId: rp.id,
          roomTypeId: dto.roomTypeId,
          arrivalDate: dto.arrivalDate,
          departureDate: dto.departureDate,
          adults: dto.adults,
          children: dto.children ?? 0,
          packageCodes: dto.packageCodes,
        });
        results.push(result);
      } catch {
        // Skip rate plans that can't be priced for this room type
      }
    }

    results.sort((a, b) => a.total - b.total);
    return { comparisons: results, cheapest: results[0] ?? null };
  }

  // ── Rate Strategy ───────────────────────────────────────

  @Get('strategy')
  @RequiresPermissions('rateplan.view')
  async getStrategy(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.getRateStrategy(tenant.propertyId);
  }

  @Put('strategy')
  @RequiresPermissions('rateplan.manage')
  async updateStrategy(
    @Body() dto: UpdateRateStrategyDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateRateStrategy({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Seasonal Overrides ──────────────────────────────────

  @Get('seasonal-overrides')
  @RequiresPermissions('rateplan.view')
  async listSeasonalOverrides(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listSeasonalOverrides(tenant.propertyId);
  }

  @Post('seasonal-overrides')
  @RequiresPermissions('rateplan.manage')
  async createSeasonalOverride(
    @Body() dto: CreateSeasonalOverrideDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createSeasonalOverride({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('seasonal-overrides/:id')
  @RequiresPermissions('rateplan.manage')
  async updateSeasonalOverride(
    @Param('id') id: string,
    @Body() dto: UpdateSeasonalOverrideDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateSeasonalOverride({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('seasonal-overrides/:id')
  @RequiresPermissions('rateplan.manage')
  async deleteSeasonalOverride(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteSeasonalOverride({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── LOS Rules ───────────────────────────────────────────

  @Get('los-rules')
  @RequiresPermissions('rateplan.view')
  async listLosRules(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listLosRules(tenant.propertyId);
  }

  @Post('los-rules')
  @RequiresPermissions('rateplan.manage')
  async createLosRule(
    @Body() dto: CreateLosRuleDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createLosRule({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('los-rules/:id')
  @RequiresPermissions('rateplan.manage')
  async updateLosRule(
    @Param('id') id: string,
    @Body() dto: UpdateLosRuleDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateLosRule({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('los-rules/:id')
  @RequiresPermissions('rateplan.manage')
  async deleteLosRule(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteLosRule({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Occupancy Rules ─────────────────────────────────────

  @Get('occupancy-rules')
  @RequiresPermissions('rateplan.view')
  async listOccupancyRules(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listOccupancyRules(tenant.propertyId);
  }

  @Post('occupancy-rules')
  @RequiresPermissions('rateplan.manage')
  async createOccupancyRule(
    @Body() dto: CreateOccupancyRuleDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createOccupancyRule({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('occupancy-rules/:id')
  @RequiresPermissions('rateplan.manage')
  async updateOccupancyRule(
    @Param('id') id: string,
    @Body() dto: UpdateOccupancyRuleDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateOccupancyRule({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('occupancy-rules/:id')
  @RequiresPermissions('rateplan.manage')
  async deleteOccupancyRule(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteOccupancyRule({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Rate Packages ───────────────────────────────────────

  @Get('packages')
  @RequiresPermissions('rateplan.view')
  async listPackages(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listRatePackages(tenant.propertyId);
  }

  @Post('packages')
  @RequiresPermissions('package.manage')
  async createPackage(
    @Body() dto: CreateRatePackageDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createRatePackage({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('packages/:id')
  @RequiresPermissions('package.manage')
  async updatePackage(
    @Param('id') id: string,
    @Body() dto: UpdateRatePackageDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateRatePackage({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('packages/:id')
  @RequiresPermissions('package.manage')
  async deletePackage(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteRatePackage({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }
}
