import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RatesService } from './rates.service';
import { CreateRatePlanDto } from './dto/create-rate-plan.dto';
import { SetRatePlanRateDto, SetRateOverrideDto, BulkRateOverrideDto } from './dto/set-rate.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('rates')
export class RatesController {
  constructor(private readonly ratesService: RatesService) {}

  // ── Rate Plans ────────────────────────────────────────────

  @Post('plans')
  createRatePlan(
    @Body() dto: CreateRatePlanDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.ratesService.createRatePlan({ dto, propertyId, actorUserId: userId });
  }

  @Get('plans')
  listRatePlans(@CurrentTenant('propertyId') propertyId: string) {
    return this.ratesService.listRatePlans(propertyId);
  }

  @Get('plans/:id')
  getRatePlan(
    @Param('id') id: string,
    @CurrentTenant('propertyId') propertyId: string,
  ) {
    return this.ratesService.getRatePlan(id, propertyId);
  }

  // ── Rate Plan Rates ───────────────────────────────────────

  @Post('plan-rates')
  setRatePlanRate(
    @Body() dto: SetRatePlanRateDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.ratesService.setRatePlanRate({ dto, propertyId, actorUserId: userId });
  }

  // ── Rate Overrides ────────────────────────────────────────

  @Post('overrides')
  setRateOverride(
    @Body() dto: SetRateOverrideDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.ratesService.setRateOverride({ dto, propertyId, actorUserId: userId });
  }

  @Post('overrides/bulk')
  bulkSetRateOverrides(
    @Body() dto: BulkRateOverrideDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.ratesService.bulkSetRateOverrides({ dto, propertyId, actorUserId: userId });
  }

  // ── Rate Calendar ─────────────────────────────────────────

  @Get('calendar')
  getRateCalendar(
    @CurrentTenant('propertyId') propertyId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('ratePlanId') ratePlanId?: string,
    @Query('roomTypeId') roomTypeId?: string,
  ) {
    return this.ratesService.getRateCalendar({
      propertyId,
      startDate,
      endDate,
      ratePlanId,
      roomTypeId,
    });
  }
}
