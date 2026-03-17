import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { RefundPaymentDto } from './dto/refund-payment.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('payments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @RequiresPermissions('payment.capture')
  async create(
    @Body() dto: CreatePaymentDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.payments.createPayment({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Post(':id/refund')
  @RequiresPermissions('payment.refund')
  async refund(
    @Param('id') id: string,
    @Body() dto: RefundPaymentDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.payments.refundPayment({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
      dto,
    });
  }

  @Get(':id')
  @RequiresPermissions('payment.view')
  async getOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.payments.getPaymentById(id, tenant.propertyId);
  }
}

