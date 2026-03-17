import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { FrontDeskService } from './frontdesk.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';

@ApiTags('frontdesk')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('frontdesk')
export class FrontDeskController {
  constructor(private readonly frontdesk: FrontDeskService) {}

  @Get('arrivals')
  @RequiresPermissions('frontdesk.view_arrivals')
  @ApiQuery({ name: 'date', required: true })
  async arrivals(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('date') date: string,
  ) {
    return this.frontdesk.arrivalsForDate(tenant.propertyId, date);
  }

  @Get('departures')
  @RequiresPermissions('frontdesk.view_departures')
  @ApiQuery({ name: 'date', required: true })
  async departures(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('date') date: string,
  ) {
    return this.frontdesk.departuresForDate(tenant.propertyId, date);
  }

  @Get('inhouse')
  @RequiresPermissions('frontdesk.view_inhouse')
  async inhouse(@CurrentTenant() tenant: { propertyId: string }) {
    return this.frontdesk.inHouse(tenant.propertyId);
  }
}

