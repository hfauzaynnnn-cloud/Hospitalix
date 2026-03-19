import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PermissionsGuard, RequiresPermissions } from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChannelSyncService } from './channel-sync.service';
import { ChannelConflictService } from './channel-conflict.service';
import { TriggerSyncDto, TriggerBulkSyncDto } from './dto/channel-sync.dto';
import {
  ResolveConflictDto,
  BulkResolveConflictDto,
  ListConflictsQueryDto,
} from './dto/channel-conflict.dto';

@Controller('channels')
@UseGuards(PermissionsGuard)
export class ChannelSyncController {
  constructor(
    private readonly syncService: ChannelSyncService,
    private readonly conflictService: ChannelConflictService,
  ) {}

  // ── Per-channel sync triggers ──────────────────────────────

  @Post(':channelId/sync/inventory')
  @RequiresPermissions('channel.sync')
  async syncInventory(
    @Param('channelId') channelId: string,
    @Body() dto: TriggerSyncDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.syncService.pushInventory({
      channelId,
      propertyId: tenant.propertyId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      actorUserId: user.id,
    });
  }

  @Post(':channelId/sync/rates')
  @RequiresPermissions('channel.sync')
  async syncRates(
    @Param('channelId') channelId: string,
    @Body() dto: TriggerSyncDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.syncService.pushRates({
      channelId,
      propertyId: tenant.propertyId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      actorUserId: user.id,
    });
  }

  @Post(':channelId/sync/restrictions')
  @RequiresPermissions('channel.sync')
  async syncRestrictions(
    @Param('channelId') channelId: string,
    @Body() dto: TriggerSyncDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.syncService.pushRestrictions({
      channelId,
      propertyId: tenant.propertyId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      actorUserId: user.id,
    });
  }

  @Post(':channelId/sync/full')
  @RequiresPermissions('channel.sync')
  async syncFull(
    @Param('channelId') channelId: string,
    @Body() dto: TriggerSyncDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.syncService.pushFullAri({
      channelId,
      propertyId: tenant.propertyId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      actorUserId: user.id,
    });
  }

  // ── Bulk sync across all channels ──────────────────────────

  @Post('sync/bulk')
  @RequiresPermissions('channel.sync')
  async bulkSync(
    @Body() dto: TriggerBulkSyncDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.syncService.pushToAllChannels({
      propertyId: tenant.propertyId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      syncType: dto.syncType as any,
      actorUserId: user.id,
    });
  }

  // ── Conflicts ──────────────────────────────────────────────

  @Get('conflicts')
  @RequiresPermissions('channel.conflict.manage')
  async listConflicts(
    @Query() query: ListConflictsQueryDto,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.conflictService.listConflicts({
      propertyId: tenant.propertyId,
      channelId: query.channelId,
      status: query.status,
      conflictType: query.conflictType,
      limit: query.limit ? parseInt(query.limit, 10) : undefined,
      offset: query.offset ? parseInt(query.offset, 10) : undefined,
    });
  }

  @Get('conflicts/summary')
  @RequiresPermissions('channel.view')
  async conflictSummary(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('channelId') channelId?: string,
  ) {
    return this.conflictService.getConflictSummary(tenant.propertyId, channelId);
  }

  @Get('conflicts/:conflictId')
  @RequiresPermissions('channel.conflict.manage')
  async getConflict(
    @Param('conflictId') conflictId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.conflictService.getConflict(conflictId, tenant.propertyId);
  }

  @Post('conflicts/:conflictId/resolve')
  @RequiresPermissions('channel.conflict.manage')
  async resolveConflict(
    @Param('conflictId') conflictId: string,
    @Body() dto: ResolveConflictDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.conflictService.resolveConflict({
      conflictId,
      propertyId: tenant.propertyId,
      resolution: dto.resolution,
      action: dto.action as any,
      actorUserId: user.id,
    });
  }

  @Post('conflicts/bulk-resolve')
  @RequiresPermissions('channel.conflict.manage')
  async bulkResolveConflicts(
    @Body() dto: BulkResolveConflictDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.conflictService.bulkResolve({
      conflictIds: dto.conflictIds,
      propertyId: tenant.propertyId,
      resolution: dto.resolution,
      action: dto.action as any,
      actorUserId: user.id,
    });
  }
}
