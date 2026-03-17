import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ReservationsService } from './reservations.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('reservations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Post()
  @RequiresPermissions('reservation.create')
  async create(
    @Body() dto: CreateReservationDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.reservations.createReservation({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Get()
  @RequiresPermissions('reservation.view')
  async list(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('status') status?: string,
    @Query('arrivalDate') arrivalDate?: string,
  ) {
    return this.reservations.searchReservations({
      propertyId: tenant.propertyId,
      status,
      arrivalDate,
    });
  }

  @Get(':id')
  @RequiresPermissions('reservation.view')
  async getOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.reservations.findByIdForProperty(id, tenant.propertyId);
  }

  @Patch(':id')
  @RequiresPermissions('reservation.modify')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateReservationDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.reservations.updateReservation({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
      dto,
    });
  }

  @Post(':id/cancel')
  @RequiresPermissions('reservation.cancel')
  async cancel(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.reservations.cancelReservation({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Post(':id/checkin')
  @RequiresPermissions('reservation.checkin')
  async checkIn(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.reservations.checkIn({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Post(':id/checkout')
  @RequiresPermissions('reservation.checkout')
  async checkOut(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.reservations.checkOut({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }
}

