import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RestrictionsService } from './restrictions.service';
import { SetRestrictionDto, BulkSetRestrictionDto } from './dto/set-restriction.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('restrictions')
export class RestrictionsController {
  constructor(private readonly restrictionsService: RestrictionsService) {}

  @Post()
  setRestriction(
    @Body() dto: SetRestrictionDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.restrictionsService.setRestriction({
      dto,
      propertyId,
      actorUserId: userId,
    });
  }

  @Post('bulk')
  bulkSetRestrictions(
    @Body() dto: BulkSetRestrictionDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.restrictionsService.bulkSetRestrictions({
      dto,
      propertyId,
      actorUserId: userId,
    });
  }

  @Get()
  getRestrictions(
    @CurrentTenant('propertyId') propertyId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('ratePlanId') ratePlanId?: string,
    @Query('roomTypeId') roomTypeId?: string,
  ) {
    return this.restrictionsService.getRestrictions({
      propertyId,
      startDate,
      endDate,
      ratePlanId,
      roomTypeId,
    });
  }

  @Get('validate')
  validateBookingRestrictions(
    @CurrentTenant('propertyId') propertyId: string,
    @Query('ratePlanId') ratePlanId: string,
    @Query('roomTypeId') roomTypeId: string,
    @Query('arrivalDate') arrivalDate: string,
    @Query('departureDate') departureDate: string,
  ) {
    return this.restrictionsService.validateBookingRestrictions({
      propertyId,
      ratePlanId,
      roomTypeId,
      arrivalDate,
      departureDate,
    });
  }
}
