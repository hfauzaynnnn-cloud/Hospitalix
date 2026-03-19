import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InventoryEngineService } from './inventory-engine.service';
import { RoomAllocationService } from './room-allocation.service';
import { InventoryManagementService } from './inventory-management.service';
import { CreateRoomBlockDto, UpdateRoomBlockDto } from './dto/room-block.dto';
import { CreateInventoryBlockDto, UpdateInventoryBlockDto } from './dto/inventory-block.dto';
import { AssignRoomDto, AutoAssignRoomDto, UnassignRoomDto, MoveRoomDto, InventoryQueryDto } from './dto/allocation.dto';
import { UpdateInventoryStrategyDto } from './dto/inventory-strategy.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('inventory-allocation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('inventory')
export class InventoryAllocationController {
  constructor(
    private readonly inventoryEngine: InventoryEngineService,
    private readonly allocation: RoomAllocationService,
    private readonly management: InventoryManagementService,
  ) {}

  // ── Inventory Availability ──────────────────────────────

  @Get('availability')
  @RequiresPermissions('inventory.view')
  async getAvailability(
    @Query() query: InventoryQueryDto,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.inventoryEngine.resolveInventory({
      propertyId: tenant.propertyId,
      startDate: query.startDate,
      endDate: query.endDate,
      roomTypeId: query.roomTypeId,
    });
  }

  @Get('candidates')
  @RequiresPermissions('inventory.view')
  async getCandidateRooms(
    @Query('roomTypeId') roomTypeId: string,
    @Query('arrivalDate') arrivalDate: string,
    @Query('departureDate') departureDate: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.inventoryEngine.getCandidateRooms({
      propertyId: tenant.propertyId,
      roomTypeId,
      arrivalDate,
      departureDate,
    });
  }

  // ── Room Assignment ─────────────────────────────────────

  @Post('assign')
  @RequiresPermissions('room.assign')
  async assignRoom(
    @Body() dto: AssignRoomDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.allocation.assignRoom({
      reservationRoomId: dto.reservationRoomId,
      roomId: dto.roomId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Post('auto-assign')
  @RequiresPermissions('room.assign')
  async autoAssignRoom(
    @Body() dto: AutoAssignRoomDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.allocation.autoAssignRoom({
      reservationRoomId: dto.reservationRoomId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
      preferredFeatures: dto.preferredFeatures,
    });
  }

  @Post('unassign')
  @RequiresPermissions('room.assign')
  async unassignRoom(
    @Body() dto: UnassignRoomDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.allocation.unassignRoom({
      reservationRoomId: dto.reservationRoomId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
      reason: dto.reason,
    });
  }

  // ── Room Move ───────────────────────────────────────────

  @Post('move')
  @RequiresPermissions('room.move')
  async moveRoom(
    @Body() dto: MoveRoomDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.allocation.moveRoom({
      reservationRoomId: dto.reservationRoomId,
      toRoomId: dto.toRoomId,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
      reason: dto.reason,
    });
  }

  @Get('moves/:reservationRoomId')
  @RequiresPermissions('inventory.view')
  async getMoveHistory(@Param('reservationRoomId') reservationRoomId: string) {
    return this.allocation.getMoveHistory(reservationRoomId);
  }

  @Get('assignments/:reservationRoomId')
  @RequiresPermissions('inventory.view')
  async getAssignmentHistory(@Param('reservationRoomId') reservationRoomId: string) {
    return this.allocation.getAssignmentHistory(reservationRoomId);
  }

  // ── Room Blocks (OOO/OOS) ──────────────────────────────

  @Get('room-blocks')
  @RequiresPermissions('inventory.view')
  async listRoomBlocks(
    @Query('roomId') roomId: string | undefined,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.management.listRoomBlocks(tenant.propertyId, roomId);
  }

  @Post('room-blocks')
  @RequiresPermissions('room_status.manage')
  async createRoomBlock(
    @Body() dto: CreateRoomBlockDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createRoomBlock({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('room-blocks/:id')
  @RequiresPermissions('room_status.manage')
  async updateRoomBlock(
    @Param('id') id: string,
    @Body() dto: UpdateRoomBlockDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateRoomBlock({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('room-blocks/:id')
  @RequiresPermissions('room_status.manage')
  async deleteRoomBlock(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteRoomBlock({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Inventory Blocks ────────────────────────────────────

  @Get('inventory-blocks')
  @RequiresPermissions('inventory.view')
  async listInventoryBlocks(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.listInventoryBlocks(tenant.propertyId);
  }

  @Post('inventory-blocks')
  @RequiresPermissions('inventory.manage')
  async createInventoryBlock(
    @Body() dto: CreateInventoryBlockDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.createInventoryBlock({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Put('inventory-blocks/:id')
  @RequiresPermissions('inventory.manage')
  async updateInventoryBlock(
    @Param('id') id: string,
    @Body() dto: UpdateInventoryBlockDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateInventoryBlock({
      id,
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  @Delete('inventory-blocks/:id')
  @RequiresPermissions('inventory.manage')
  async deleteInventoryBlock(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.deleteInventoryBlock({
      id,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }

  // ── Inventory Strategy ──────────────────────────────────

  @Get('strategy')
  @RequiresPermissions('inventory.view')
  async getStrategy(@CurrentTenant() tenant: { propertyId: string }) {
    return this.management.getStrategy(tenant.propertyId);
  }

  @Put('strategy')
  @RequiresPermissions('inventory.manage')
  async updateStrategy(
    @Body() dto: UpdateInventoryStrategyDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.management.updateStrategy({
      dto,
      propertyId: tenant.propertyId,
      actorUserId: user.id,
    });
  }
}
