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
import { ChannelsService } from './channels.service';
import { AriPushService } from './ari-push.service';
import { ChannelAdminService } from './channel-admin.service';
import { CreateChannelDto } from './dto/create-channel.dto';
import {
  CreateChannelRoomMappingDto,
  CreateChannelRatePlanMappingDto,
} from './dto/create-channel-mapping.dto';

@Controller('channels')
@UseGuards(PermissionsGuard)
export class ChannelsController {
  constructor(
    private readonly channelsService: ChannelsService,
    private readonly ariPush: AriPushService,
    private readonly channelAdmin: ChannelAdminService,
  ) {}

  // ── Channel CRUD ──────────────────────────────────────────

  @Post()
  @RequiresPermissions('channel.create')
  async createChannel(
    @Body() dto: CreateChannelDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelsService.createChannel({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Get()
  @RequiresPermissions('channel.view')
  async listChannels(@CurrentTenant() tenant: { propertyId: string }) {
    return this.channelsService.listChannels(tenant.propertyId);
  }

  @Get(':channelId')
  @RequiresPermissions('channel.view')
  async getChannel(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.channelsService.getChannel(channelId, tenant.propertyId);
  }

  @Post(':channelId/activate')
  @RequiresPermissions('channel.manage')
  async activateChannel(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelsService.activateChannel({
      channelId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Room Mappings ─────────────────────────────────────────

  @Post('mappings/rooms')
  @RequiresPermissions('channel.manage')
  async createRoomMapping(
    @Body() dto: CreateChannelRoomMappingDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelsService.createRoomMapping({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Get(':channelId/mappings/rooms')
  @RequiresPermissions('channel.view')
  async listRoomMappings(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.channelsService.listRoomMappings(channelId, tenant.propertyId);
  }

  // ── Rate Plan Mappings ────────────────────────────────────

  @Post('mappings/rate-plans')
  @RequiresPermissions('channel.manage')
  async createRatePlanMapping(
    @Body() dto: CreateChannelRatePlanMappingDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelsService.createRatePlanMapping({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Get(':channelId/mappings/rate-plans')
  @RequiresPermissions('channel.view')
  async listRatePlanMappings(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.channelsService.listRatePlanMappings(channelId, tenant.propertyId);
  }

  // ── Admin: Manual ARI Push ───────────────────────────────

  @Post(':channelId/push-ari')
  @RequiresPermissions('channel.manage')
  async pushAri(
    @Param('channelId') channelId: string,
    @Body() body: { startDate: string; endDate: string },
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelAdmin.triggerAriPush({
      channelId,
      propertyId: tenant.propertyId,
      startDate: body.startDate,
      endDate: body.endDate,
      actorUserId: user.id,
    });
  }

  // ── Admin: Manual Booking Poll ──────────────────────────

  @Post(':channelId/poll-bookings')
  @RequiresPermissions('channel.manage')
  async pollBookings(
    @Param('channelId') channelId: string,
    @Body() body: { windowStartDate: string; windowEndDate: string },
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelAdmin.triggerBookingPoll({
      channelId,
      propertyId: tenant.propertyId,
      windowStartDate: body.windowStartDate,
      windowEndDate: body.windowEndDate,
      actorUserId: user.id,
    });
  }

  // ── Admin: Sync Logs ────────────────────────────────────

  @Get(':channelId/sync-logs')
  @RequiresPermissions('channel.view')
  async listSyncLogs(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.channelAdmin.listSyncLogs({
      channelId,
      propertyId: tenant.propertyId,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get('sync-logs/:logId')
  @RequiresPermissions('channel.view')
  async getSyncLogDetail(@Param('logId') logId: string) {
    return this.channelAdmin.getSyncLogDetail(logId);
  }

  // ── Admin: Retry Failed/Dead-Letter ─────────────────────

  @Post('sync-logs/:logId/retry')
  @RequiresPermissions('channel.manage')
  async retrySyncLog(
    @Param('logId') logId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelAdmin.retrySyncLog({
      syncLogId: logId,
      actorUserId: user.id,
      propertyId: tenant.propertyId,
    });
  }

  // ── Admin: Test Connection ──────────────────────────────

  @Post(':channelId/test-connection')
  @RequiresPermissions('channel.manage')
  async testConnection(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelAdmin.testConnection({
      channelId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Admin: Sync Room Types from OTA ─────────────────────

  @Post(':channelId/sync-room-types')
  @RequiresPermissions('channel.manage')
  async syncRoomTypes(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelAdmin.syncRoomTypes({
      channelId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Admin: Sync Rate Plans from OTA ─────────────────────

  @Post(':channelId/sync-rate-plans')
  @RequiresPermissions('channel.manage')
  async syncRatePlans(
    @Param('channelId') channelId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.channelAdmin.syncRatePlans({
      channelId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }
}
