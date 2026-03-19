import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AvailabilityService } from './availability.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';

@UseGuards(JwtAuthGuard)
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Get()
  getAvailability(
    @CurrentTenant('propertyId') propertyId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('roomTypeId') roomTypeId?: string,
    @Query('adults') adults?: string,
    @Query('children') children?: string,
  ) {
    return this.availabilityService.getAvailability({
      propertyId,
      startDate,
      endDate,
      roomTypeId,
      adults: adults ? parseInt(adults, 10) : undefined,
      children: children ? parseInt(children, 10) : undefined,
    });
  }

  @Get('check')
  checkAvailability(
    @CurrentTenant('propertyId') propertyId: string,
    @Query('roomTypeId') roomTypeId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('roomsNeeded') roomsNeeded?: string,
  ) {
    return this.availabilityService.checkAvailability({
      propertyId,
      roomTypeId,
      startDate,
      endDate,
      roomsNeeded: roomsNeeded ? parseInt(roomsNeeded, 10) : 1,
    });
  }
}
