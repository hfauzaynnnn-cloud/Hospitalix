import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FoliosService } from './folios.service';
import { OpenFolioDto } from './dto/open-folio.dto';
import { PostFolioPostingDto } from './dto/post-charge.dto';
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
@Controller('folios')
export class FoliosController {
  constructor(private readonly folios: FoliosService) {}

  @Post(':reservationId/open')
  @RequiresPermissions('folio.open')
  async open(
    @Param('reservationId') reservationId: string,
    @Body() _body: OpenFolioDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.folios.openFolioForReservation({
      reservationId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Get(':id')
  @RequiresPermissions('folio.view')
  async getOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.folios.getFolioByIdForProperty(id, tenant.propertyId);
  }

  @Post(':id/postings')
  @RequiresPermissions('folio.post_charge')
  async postCharge(
    @Param('id') id: string,
    @Body() dto: PostFolioPostingDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.folios.postToFolio({
      folioId: id,
      propertyId: tenant.propertyId,
      dto,
      actorUserId: user.id,
    });
  }

  @Post(':id/postings/:postingId/reverse')
  @RequiresPermissions('folio.reverse_posting')
  async reversePosting(
    @Param('id') id: string,
    @Param('postingId') postingId: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.folios.reversePosting({
      folioId: id,
      postingId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }
}

