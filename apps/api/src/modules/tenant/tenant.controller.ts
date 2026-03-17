import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { TenantService } from './tenant.service';

class CreateTenantDto {
  organizationName!: string;
  organizationSlug!: string;
  propertyName!: string;
  timezone?: string;
  currency?: string;
}

@ApiTags('tenancy')
@Controller('tenancy')
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createTenant(@Body() body: CreateTenantDto) {
    return this.tenantService.createOrganizationAndProperty(body);
  }
}

