import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { NightAuditService } from './night-audit.service';
import { BusinessDateService } from './business-date.service';
import { NightAuditReconciliationService } from './night-audit-reconciliation.service';
import { CurrentTenant, CurrentTenantContext } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserData } from '../../common/decorators/current-user.decorator';
import { RequirePermission, Permissions } from '../../common/decorators/require-permission.decorator';
import {
  TriggerNightAuditDto,
  OverrideCompletionDto,
  RetryAuditStepDto,
  AcknowledgeValidationItemDto,
  UpdateBusinessDateDto,
  UpdateNightAuditStrategyDto,
} from './dto/night-audit.dto';

@ApiTags('night-audit')
@ApiBearerAuth()
@Controller('night-audit')
export class NightAuditController {
  constructor(
    private readonly nightAuditService: NightAuditService,
    private readonly businessDateService: BusinessDateService,
    private readonly reconciliationService: NightAuditReconciliationService,
  ) {}

  // ── Business Date ──────────────────────────────────────────

  @Get('business-date')
  @ApiOperation({ summary: 'Get current business date for property' })
  @RequirePermission(Permissions.VIEW_NIGHT_AUDIT)
  async getBusinessDate(@CurrentTenant() tenant: CurrentTenantContext) {
    return this.businessDateService.getBusinessDate(tenant.propertyId);
  }

  @Put('business-date')
  @ApiOperation({ summary: 'Manually set business date (admin)' })
  @RequirePermission(Permissions.MANAGE_BUSINESS_DATE)
  async setBusinessDate(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
    @Body() dto: UpdateBusinessDateDto,
  ) {
    return this.businessDateService.setBusinessDate(
      tenant.propertyId,
      dto.date,
      user.id,
      dto.notes,
    );
  }

  @Post('business-date/lock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lock business date' })
  @RequirePermission(Permissions.MANAGE_BUSINESS_DATE)
  async lockBusinessDate(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
  ) {
    await this.businessDateService.lockBusinessDate(tenant.propertyId, user.id);
    return { locked: true };
  }

  @Post('business-date/unlock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unlock business date' })
  @RequirePermission(Permissions.MANAGE_BUSINESS_DATE)
  async unlockBusinessDate(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
  ) {
    await this.businessDateService.unlockBusinessDate(tenant.propertyId, user.id);
    return { locked: false };
  }

  // ── Strategy ───────────────────────────────────────────────

  @Get('strategy')
  @ApiOperation({ summary: 'Get night audit strategy for property' })
  @RequirePermission(Permissions.VIEW_NIGHT_AUDIT)
  async getStrategy(@CurrentTenant() tenant: CurrentTenantContext) {
    return this.businessDateService.getStrategy(tenant.propertyId);
  }

  @Patch('strategy')
  @ApiOperation({ summary: 'Update night audit strategy' })
  @RequirePermission(Permissions.MANAGE_PROPERTY_SETTINGS)
  async updateStrategy(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
    @Body() dto: UpdateNightAuditStrategyDto,
  ) {
    return this.businessDateService.updateStrategy(tenant.propertyId, dto, user.id);
  }

  // ── Preview / Pre-check ────────────────────────────────────

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview night audit validations without executing' })
  @RequirePermission(Permissions.VIEW_NIGHT_AUDIT)
  async preview(@CurrentTenant() tenant: CurrentTenantContext) {
    return this.nightAuditService.preview(tenant.propertyId);
  }

  // ── Execute Night Audit ────────────────────────────────────

  @Post('execute')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Execute night audit for property' })
  @RequirePermission(Permissions.RUN_NIGHT_AUDIT)
  async execute(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
    @Body() dto?: TriggerNightAuditDto,
  ) {
    return this.nightAuditService.execute(tenant.propertyId, user.id, {
      skipPrecheck: dto?.skipPrecheck,
      forceCompletion: dto?.forceCompletion,
      overrideReason: dto?.overrideReason,
    });
  }

  // ── Force Complete (override) ──────────────────────────────

  @Post('force-complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Force complete night audit with override' })
  @RequirePermission(Permissions.OVERRIDE_NIGHT_AUDIT)
  async forceComplete(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
    @Body() dto: OverrideCompletionDto,
  ) {
    return this.nightAuditService.forceComplete(
      tenant.propertyId,
      user.id,
      dto.reason,
      dto.acknowledgeAllWarnings,
    );
  }

  // ── Retry ──────────────────────────────────────────────────

  @Post('retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry a failed night audit step' })
  @RequirePermission(Permissions.RUN_NIGHT_AUDIT)
  async retryStep(
    @CurrentTenant() tenant: CurrentTenantContext,
    @CurrentUser() user: CurrentUserData,
    @Body() dto: RetryAuditStepDto,
  ) {
    return this.nightAuditService.retryStep(
      tenant.propertyId,
      dto.runId ?? '',
      dto.stepName,
      user.id,
    );
  }

  // ── Run History ────────────────────────────────────────────

  @Get('runs')
  @ApiOperation({ summary: 'Get night audit run history' })
  @RequirePermission(Permissions.VIEW_NIGHT_AUDIT)
  async getRunHistory(
    @CurrentTenant() tenant: CurrentTenantContext,
    @Query('limit') limit?: number,
    @Query('status') status?: string,
  ) {
    return this.nightAuditService.getRunHistory(
      tenant.propertyId,
      limit ? Number(limit) : 20,
      status,
    );
  }

  @Get('runs/:runId')
  @ApiOperation({ summary: 'Get a specific night audit run' })
  @RequirePermission(Permissions.VIEW_NIGHT_AUDIT)
  async getRunById(
    @CurrentTenant() tenant: CurrentTenantContext,
    @Param('runId') runId: string,
  ) {
    return this.nightAuditService.getRunById(tenant.propertyId, runId);
  }

  // ── Validation Items ───────────────────────────────────────

  @Get('runs/:runId/validations')
  @ApiOperation({ summary: 'Get validation items for a run' })
  @RequirePermission(Permissions.VIEW_NIGHT_AUDIT)
  async getValidationItems(
    @Param('runId') runId: string,
    @Query('severity') severity?: string,
  ) {
    return this.nightAuditService.getValidationItems(runId, severity);
  }

  @Post('validations/:itemId/acknowledge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Acknowledge a validation item' })
  @RequirePermission(Permissions.RUN_NIGHT_AUDIT)
  async acknowledgeValidationItem(
    @Param('itemId') itemId: string,
    @CurrentUser() user: CurrentUserData,
    @Body() dto?: AcknowledgeValidationItemDto,
  ) {
    return this.nightAuditService.acknowledgeValidationItem(
      itemId,
      user.id,
      dto?.note,
    );
  }

  @Post('validations/:itemId/override')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Override a validation item (elevated permission)' })
  @RequirePermission(Permissions.OVERRIDE_NIGHT_AUDIT)
  async overrideValidationItem(
    @Param('itemId') itemId: string,
    @CurrentUser() user: CurrentUserData,
    @Body() dto: OverrideCompletionDto,
  ) {
    return this.nightAuditService.overrideValidationItem(
      itemId,
      user.id,
      dto.reason,
    );
  }

  // ── Reconciliation / Summaries ─────────────────────────────

  @Get('runs/:runId/summary')
  @ApiOperation({ summary: 'Get audit run reconciliation summary' })
  @RequirePermission(Permissions.VIEW_RECONCILIATION)
  async getRunSummary(
    @CurrentTenant() tenant: CurrentTenantContext,
    @Param('runId') runId: string,
  ) {
    return this.nightAuditService.getReconciliationSummary(
      tenant.propertyId,
      runId,
    );
  }

  @Get('payments-summary')
  @ApiOperation({ summary: 'Get payment summary for a business date' })
  @RequirePermission(Permissions.VIEW_RECONCILIATION)
  async getPaymentsSummary(
    @CurrentTenant() tenant: CurrentTenantContext,
    @Query('date') date: string,
  ) {
    return this.reconciliationService.getPaymentSummaryForDate(
      tenant.propertyId,
      date,
    );
  }
}
