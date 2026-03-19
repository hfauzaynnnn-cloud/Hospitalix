import {
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdvancedFolioService } from './advanced-folio.service';
import { SplitFolioDto } from './dto/split-folio.dto';
import { TransferPostingDto } from './dto/transfer-posting.dto';
import { CheckoutOverrideDto } from './dto/checkout-override.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('folios')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller()
export class AdvancedFolioController {
  constructor(private readonly advancedFolio: AdvancedFolioService) {}

  @Post('folios/:id/split')
  @RequiresPermissions('folio.split')
  async split(
    @Param('id') id: string,
    @Body() dto: SplitFolioDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.advancedFolio.splitFolio({
      folioId: id,
      propertyId: tenant.propertyId,
      postingIds: dto.postingIds,
      label: dto.label,
      actorUserId: user.id,
    });
  }

  @Post('folios/:id/postings/:postingId/transfer')
  @RequiresPermissions('folio.transfer')
  async transfer(
    @Param('id') id: string,
    @Param('postingId') postingId: string,
    @Body() dto: TransferPostingDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.advancedFolio.transferPosting({
      folioId: id,
      postingId,
      targetFolioId: dto.targetFolioId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Post('folios/:id/settlement-check')
  @RequiresPermissions('folio.view')
  async settlementCheck(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.advancedFolio.settlementCheck({
      folioId: id,
      propertyId: tenant.propertyId,
    });
  }

  @Post('reservations/:id/checkout-override')
  @RequiresPermissions('reservation.checkout_override')
  async checkoutOverride(
    @Param('id') id: string,
    @Body() dto: CheckoutOverrideDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.advancedFolio.checkoutOverride({
      reservationId: id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
      reason: dto.reason,
    });
  }
}
