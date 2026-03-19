import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { CreateRoomTypeDto } from './dto/create-room-type.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  // ── Room Types ────────────────────────────────────────────

  @Post('room-types')
  createRoomType(
    @Body() dto: CreateRoomTypeDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.inventoryService.createRoomType({
      dto,
      propertyId,
      actorUserId: userId,
    });
  }

  @Get('room-types')
  listRoomTypes(@CurrentTenant('propertyId') propertyId: string) {
    return this.inventoryService.listRoomTypes(propertyId);
  }

  @Get('room-types/:id')
  getRoomType(
    @Param('id') id: string,
    @CurrentTenant('propertyId') propertyId: string,
  ) {
    return this.inventoryService.getRoomType(id, propertyId);
  }

  // ── Rooms ─────────────────────────────────────────────────

  @Post('rooms')
  createRoom(
    @Body() dto: CreateRoomDto,
    @CurrentTenant('propertyId') propertyId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.inventoryService.createRoom({
      dto,
      propertyId,
      actorUserId: userId,
    });
  }

  @Get('rooms')
  listRooms(
    @CurrentTenant('propertyId') propertyId: string,
    @Query('roomTypeId') roomTypeId?: string,
  ) {
    return this.inventoryService.listRooms(propertyId, roomTypeId);
  }
}
