import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ReportingService } from './reporting.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DateRangeQueryDto, SingleDateQueryDto } from './dto/report-query.dto';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('reports')
export class ReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get('daily-summary')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'date', required: true })
  async dailySummary(
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
    @Query() query: SingleDateQueryDto,
  ) {
    return this.reporting.getDailySummary({
      propertyId: tenant.propertyId,
      date: query.date,
      actorUserId: user.id,
    });
  }

  @Get('occupancy')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async occupancy(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: DateRangeQueryDto,
  ) {
    return this.reporting.getOccupancyReport({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('revenue')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async revenue(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: DateRangeQueryDto,
  ) {
    return this.reporting.getRevenueReport({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('adr-revpar')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async adrRevpar(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: DateRangeQueryDto,
  ) {
    return this.reporting.getAdrRevparReport({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('arrivals-departures')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'date', required: true })
  async arrivalsDepartures(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: SingleDateQueryDto,
  ) {
    return this.reporting.getArrivalsDeparturesReport({
      propertyId: tenant.propertyId,
      date: query.date,
    });
  }

  @Get('open-balances')
  @RequiresPermissions('reports.view')
  async openBalances(
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.reporting.getOpenBalancesReport({
      propertyId: tenant.propertyId,
    });
  }

  @Get('channel-production')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async channelProduction(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: DateRangeQueryDto,
  ) {
    return this.reporting.getChannelProductionReport({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('cashier-summary')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async cashierSummary(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: DateRangeQueryDto,
  ) {
    return this.reporting.getCashierSummaryReport({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('night-audit-summary')
  @RequiresPermissions('reports.view')
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async nightAuditSummary(
    @CurrentTenant() tenant: { propertyId: string },
    @Query() query: DateRangeQueryDto,
  ) {
    return this.reporting.getNightAuditSummaryReport({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }
}
