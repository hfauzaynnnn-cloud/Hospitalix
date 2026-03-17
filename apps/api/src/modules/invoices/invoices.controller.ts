import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InvoicesService } from './invoices.service';
import { IssueInvoiceDto } from './dto/issue-invoice.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('invoices')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Post()
  @RequiresPermissions('invoice.issue')
  async issue(
    @Body() dto: IssueInvoiceDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.invoices.issueInvoice({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Get(':id')
  @RequiresPermissions('invoice.view')
  async getOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.invoices.getInvoiceById(id, tenant.propertyId);
  }
}

