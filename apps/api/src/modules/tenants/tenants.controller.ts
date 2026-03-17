import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('tenants')
@UseGuards(JwtAuthGuard)
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('organizations/:id')
  async getOrganization(@Param('id') id: string) {
    return this.tenantsService.getOrganization(id);
  }

  @Get('properties/:id')
  async getProperty(@Param('id') id: string) {
    return this.tenantsService.getProperty(id);
  }

  @Post('organizations/:orgId/properties')
  async createProperty(
    @Param('orgId') orgId: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    return this.tenantsService.createProperty(orgId, body, user.userId);
  }
}
