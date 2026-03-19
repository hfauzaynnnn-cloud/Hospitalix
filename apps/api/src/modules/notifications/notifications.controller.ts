import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { SendNotificationDto } from './dto/send-notification.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post('send')
  @RequiresPermissions('notifications.send')
  async send(
    @Body() dto: SendNotificationDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    const logId = await this.notifications.manualSend({
      propertyId: tenant.propertyId,
      channel: dto.channel,
      templateKey: dto.templateKey,
      recipientEmail: dto.recipientEmail,
      recipientPhone: dto.recipientPhone,
      reservationId: dto.reservationId,
      context: dto.context,
      actorUserId: user.id,
    });
    return { id: logId, status: 'queued' };
  }

  @Post(':id/resend')
  @RequiresPermissions('notifications.send')
  async resend(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    const newLogId = await this.notifications.resend({
      notificationId: id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
    return { id: newLogId, status: 'queued' };
  }

  @Get()
  @RequiresPermissions('notifications.view')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'reservationId', required: false })
  async list(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('status') status?: string,
    @Query('reservationId') reservationId?: string,
  ) {
    return this.notifications.list({
      propertyId: tenant.propertyId,
      status,
      reservationId,
    });
  }

  @Get(':id')
  @RequiresPermissions('notifications.view')
  async findOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.notifications.findById(id, tenant.propertyId);
  }
}
