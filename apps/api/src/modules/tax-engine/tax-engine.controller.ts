import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TaxEngineService } from './tax-engine.service';
import { TaxManagementService } from './tax-management.service';
import { FiscalComplianceService } from './fiscal-compliance.service';
import { CreateTaxRuleDto, UpdateTaxRuleDto } from './dto/tax-rule.dto';
import { CreateTaxBracketDto } from './dto/tax-bracket.dto';
import { UpdateTaxStrategyDto } from './dto/tax-strategy.dto';
import { CreateTaxExemptionDto, UpdateTaxExemptionDto } from './dto/tax-exemption.dto';
import { TaxQuoteDto, TaxReportQueryDto } from './dto/tax-query.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('tax-engine')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('tax-engine')
export class TaxEngineController {
  constructor(
    private readonly taxEngine: TaxEngineService,
    private readonly management: TaxManagementService,
    private readonly fiscal: FiscalComplianceService,
  ) {}

  // ── Tax Quote / Debug ───────────────────────────────────

  @Post('quote')
  @RequiresPermissions('tax.view')
  async getTaxQuote(
    @Body() dto: TaxQuoteDto,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.taxEngine.calculateTax({
      propertyId: tenant.propertyId,
      amount: dto.amount,
      postingCode: dto.postingCode,
      nights: dto.nights,
      persons: dto.persons,
      roomTypeId: dto.roomTypeId,
      ratePlanId: dto.ratePlanId,
      reservationId: dto.reservationId,
      guestProfileId: dto.guestProfileId,
      companyAccountId: dto.companyAccountId,
      pricingModeOverride: dto.pricingModeOverride,
    });
  }

  // ── Tax Strategy ────────────────────────────────────────

  @Get('strategy')
  @RequiresPermissions('tax.view')
  async getStrategy(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.getTaxStrategy(tenant.propertyId);
  }

  @Put('strategy')
  @RequiresPermissions('tax.manage')
  async updateStrategy(
    @Body() dto: UpdateTaxStrategyDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateTaxStrategy({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Tax Rules ───────────────────────────────────────────

  @Get('rules')
  @RequiresPermissions('tax.view')
  async listRules(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listTaxRules(tenant.propertyId);
  }

  @Post('rules')
  @RequiresPermissions('tax.manage')
  async createRule(
    @Body() dto: CreateTaxRuleDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createTaxRule({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('rules/:id')
  @RequiresPermissions('tax.manage')
  async updateRule(
    @Param('id') id: string,
    @Body() dto: UpdateTaxRuleDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateTaxRule({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('rules/:id')
  @RequiresPermissions('tax.manage')
  async deleteRule(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteTaxRule({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Tax Brackets ────────────────────────────────────────

  @Post('rules/:ruleId/brackets')
  @RequiresPermissions('tax.manage')
  async createBracket(
    @Param('ruleId') ruleId: string,
    @Body() dto: CreateTaxBracketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createTaxBracket({
      taxRuleId: ruleId,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('brackets/:id')
  @RequiresPermissions('tax.manage')
  async deleteBracket(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteTaxBracket({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Tax Exemptions ──────────────────────────────────────

  @Get('exemptions')
  @RequiresPermissions('tax.view')
  async listExemptions(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listTaxExemptions(tenant.propertyId);
  }

  @Post('exemptions')
  @RequiresPermissions('tax.manage')
  async createExemption(
    @Body() dto: CreateTaxExemptionDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createTaxExemption({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('exemptions/:id')
  @RequiresPermissions('tax.manage')
  async updateExemption(
    @Param('id') id: string,
    @Body() dto: UpdateTaxExemptionDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateTaxExemption({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('exemptions/:id')
  @RequiresPermissions('tax.manage')
  async deleteExemption(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteTaxExemption({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Tax Reports ─────────────────────────────────────────

  @Get('reports/summary')
  @RequiresPermissions('tax.report')
  async getTaxSummary(
    @Query() query: TaxReportQueryDto,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.management.getTaxSummary({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  // ── Fiscal Debug ────────────────────────────────────────

  @Get('fiscal/providers')
  @RequiresPermissions('fiscal.manage')
  async getFiscalProviders() {
    return this.fiscal.getProviderStatus();
  }
}
