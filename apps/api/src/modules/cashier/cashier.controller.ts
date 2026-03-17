import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CashierService } from './cashier.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('cashier')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('cashier')
export class CashierController {
  constructor(private readonly cashier: CashierService) {}

  @Post('shifts/open')
  @RequiresPermissions('cashier.shift.open')
  async open(
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.cashier.openShift({
      propertyId: tenant.propertyId,
      userId: user.id,
    });
  }

  @Post('shifts/:id/close')
  @RequiresPermissions('cashier.shift.close')
  async close(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.cashier.closeShift({
      id,
      propertyId: tenant.propertyId,
      userId: user.id,
    });
  }

  @Get('shifts/:id')
  @RequiresPermissions('cashier.shift.view')
  async getOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.cashier.getShiftById(id, tenant.propertyId);
  }
}

