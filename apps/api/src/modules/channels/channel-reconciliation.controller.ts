import { Controller, Get, Param, Post, Query, UseGuards, Logger } from '@nestjs/common';
import { ChannelReconciliationService } from './channel-reconciliation.service';
import { PermissionsGuard, RequiresPermissions } from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';
import { ReconciliationSummary, ReplayResult } from './dto/channel-reconciliation.dto';

@Controller('channels')
@UseGuards(PermissionsGuard)
export class ChannelReconciliationController {
  private readonly logger = new Logger(ChannelReconciliationController.name);

  constructor(
    private readonly reconciliationService: ChannelReconciliationService,
    private readonly auditService: AuditService,
  ) {}

  @Get(':channelId/reconciliation/health')
  @RequiresPermissions('channel.view')
  async getHealthSummary(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ): Promise<ReconciliationSummary> {
    return this.reconciliationService.getHealthSummary(tenant.propertyId, channelId);
  }

  @Post(':channelId/reconciliation/recover')
  @RequiresPermissions('channel.manage')
  async recoverFailedSyncs(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ): Promise<ReplayResult> {
    const result = await this.reconciliationService.recoverFailedSyncs(tenant.propertyId, channelId);

    await this.auditService.recordEvent({
      actorId: user.id,
      propertyId: tenant.propertyId,
      action: 'CHANNEL_RECONCILIATION_RECOVERY_TRIGGERED',
      entityType: 'channel',
      entityId: channelId,
      beforeState: null,
      afterState: { result },
      ipAddress: null,
    });

    return result;
  }

  @Post(':channelId/reconciliation/trigger')
  @RequiresPermissions('channel.manage')
  async triggerReconciliation(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ): Promise<ReconciliationSummary> {
    const summary = await this.reconciliationService.getHealthSummary(tenant.propertyId, channelId);

    await this.auditService.recordEvent({
      actorId: user.id,
      propertyId: tenant.propertyId,
      action: 'CHANNEL_RECONCILIATION_COMPLETED',
      entityType: 'channel',
      entityId: channelId,
      beforeState: null,
      afterState: { summary },
      ipAddress: null,
    });

    return summary;
  }

  @Post(':channelId/reconciliation/recover-dead-letter')
  @RequiresPermissions('channel.manage')
  async recoverDeadLetterJobs(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ): Promise<ReplayResult> {
    const result = await this.reconciliationService.recoverDeadLetterJobs(tenant.propertyId, channelId);

    await this.auditService.recordEvent({
      actorId: user.id,
      propertyId: tenant.propertyId,
      action: 'CHANNEL_DEAD_LETTER_RECOVERY_TRIGGERED',
      entityType: 'channel',
      entityId: channelId,
      beforeState: null,
      afterState: { result },
      ipAddress: null,
    });

    return result;
  }

  @Get(':channelId/reconciliation/enhanced-health')
  @RequiresPermissions('channel.view')
  async getEnhancedHealthSummary(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.reconciliationService.getEnhancedHealthSummary(tenant.propertyId, channelId);
  }

  @Get(':channelId/reconciliation/drift')
  @RequiresPermissions('channel.view')
  async detectDrift(
    @Param('channelId') channelId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.reconciliationService.detectAvailabilityDrift(
      tenant.propertyId,
      channelId,
      startDate,
      endDate,
    );
  }
}
