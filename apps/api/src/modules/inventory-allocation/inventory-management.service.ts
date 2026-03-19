import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class InventoryManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private get roomBlockModel() { return (this.prisma as any).roomBlock; }
  private get inventoryBlockModel() { return (this.prisma as any).inventoryBlock; }
  private get inventoryStrategyModel() { return (this.prisma as any).inventoryStrategy; }

  // ── Room Blocks (OOO/OOS/maintenance etc.) ──────────────

  async createRoomBlock(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;

    if (new Date(dto.endDate) < new Date(dto.startDate)) {
      throw new BadRequestException({ code: 'INV_010', message: 'endDate must be >= startDate' });
    }

    const room = await this.prisma.room.findFirst({
      where: { id: dto.roomId, propertyId: params.propertyId },
    });
    if (!room) throw new NotFoundException('Room not found');

    const block = await this.roomBlockModel.create({
      data: {
        roomId: dto.roomId,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        blockType: dto.blockType,
        reason: dto.reason ?? null,
        notes: dto.notes ?? null,
        expectedReturn: dto.expectedReturn ? new Date(dto.expectedReturn) : null,
        isActive: dto.isActive ?? true,
        createdByUserId: params.actorUserId,
      },
    });

    // If OOO or OOS, also update the room status
    if (dto.blockType === 'out_of_order') {
      await this.prisma.room.update({
        where: { id: dto.roomId },
        data: { status: 'out_of_order' },
      });
    } else if (dto.blockType === 'out_of_service') {
      await this.prisma.room.update({
        where: { id: dto.roomId },
        data: { status: 'out_of_service' },
      });
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_BLOCK_CREATED',
      entityType: 'room_block',
      entityId: block.id,
      afterState: block as any,
    });

    return block;
  }

  async updateRoomBlock(params: {
    id: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.roomBlockModel.findUnique({ where: { id: params.id } });
    if (!existing) throw new NotFoundException('Room block not found');

    // Verify ownership via room
    const room = await this.prisma.room.findFirst({
      where: { id: existing.roomId, propertyId: params.propertyId },
    });
    if (!room) throw new NotFoundException('Room block not found for this property');

    const data: any = {};
    if (params.dto.startDate !== undefined) data.startDate = new Date(params.dto.startDate);
    if (params.dto.endDate !== undefined) data.endDate = new Date(params.dto.endDate);
    if (params.dto.blockType !== undefined) data.blockType = params.dto.blockType;
    if (params.dto.reason !== undefined) data.reason = params.dto.reason;
    if (params.dto.notes !== undefined) data.notes = params.dto.notes;
    if (params.dto.expectedReturn !== undefined) data.expectedReturn = params.dto.expectedReturn ? new Date(params.dto.expectedReturn) : null;
    if (params.dto.isActive !== undefined) data.isActive = params.dto.isActive;

    const updated = await this.roomBlockModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_BLOCK_UPDATED',
      entityType: 'room_block',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteRoomBlock(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.roomBlockModel.findUnique({ where: { id: params.id } });
    if (!existing) throw new NotFoundException('Room block not found');

    const room = await this.prisma.room.findFirst({
      where: { id: existing.roomId, propertyId: params.propertyId },
    });
    if (!room) throw new NotFoundException('Room block not found for this property');

    await this.roomBlockModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_BLOCK_DELETED',
      entityType: 'room_block',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listRoomBlocks(propertyId: string, roomId?: string) {
    const where: any = { room: { propertyId } };
    if (roomId) where.roomId = roomId;

    return this.roomBlockModel.findMany({
      where,
      include: { room: { select: { id: true, number: true, roomTypeId: true } } },
      orderBy: { startDate: 'asc' },
    });
  }

  // ── Inventory Blocks (stop-sell, allotment reduction, etc.) ──

  async createInventoryBlock(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;

    if (new Date(dto.endDate) < new Date(dto.startDate)) {
      throw new BadRequestException({ code: 'INV_020', message: 'endDate must be >= startDate' });
    }
    if (dto.quantity !== undefined && dto.quantity < 0) {
      throw new BadRequestException({ code: 'INV_021', message: 'quantity must be >= 0' });
    }

    const block = await this.inventoryBlockModel.create({
      data: {
        propertyId: params.propertyId,
        roomTypeId: dto.roomTypeId ?? null,
        blockType: dto.blockType,
        name: dto.name,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        quantity: dto.quantity ?? 0,
        reason: dto.reason ?? null,
        notes: dto.notes ?? null,
        isActive: dto.isActive ?? true,
        createdByUserId: params.actorUserId,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'INVENTORY_BLOCK_CREATED',
      entityType: 'inventory_block',
      entityId: block.id,
      afterState: block as any,
    });

    return block;
  }

  async updateInventoryBlock(params: {
    id: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.inventoryBlockModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Inventory block not found');

    const data: any = {};
    const fields = ['roomTypeId', 'blockType', 'name', 'quantity', 'reason', 'notes', 'isActive'];
    for (const f of fields) {
      if (params.dto[f] !== undefined) data[f] = params.dto[f];
    }
    if (params.dto.startDate !== undefined) data.startDate = new Date(params.dto.startDate);
    if (params.dto.endDate !== undefined) data.endDate = new Date(params.dto.endDate);

    const updated = await this.inventoryBlockModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'INVENTORY_BLOCK_UPDATED',
      entityType: 'inventory_block',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteInventoryBlock(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.inventoryBlockModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Inventory block not found');

    await this.inventoryBlockModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'INVENTORY_BLOCK_DELETED',
      entityType: 'inventory_block',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listInventoryBlocks(propertyId: string) {
    return this.inventoryBlockModel.findMany({
      where: { propertyId },
      orderBy: { startDate: 'asc' },
    });
  }

  // ── Inventory Strategy ──────────────────────────────────

  async getStrategy(propertyId: string) {
    const strat = await this.inventoryStrategyModel.findUnique?.({ where: { propertyId } })
      .catch(() => null);
    return strat ?? {
      propertyId,
      roomAssignmentRequiredAtCheckin: true,
      autoAssignOnCheckin: false,
      allowPreAssignment: true,
      allowRoomMovesAfterCheckin: true,
      housekeepingEnforcement: true,
      overbookingMode: 'none',
      overbookingBuffer: 0,
      overbookingBufferPct: 0,
      tentativeConsumesInventory: false,
      holdConsumesInventory: false,
    };
  }

  async updateStrategy(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const before = await this.getStrategy(params.propertyId);

    const updateData: any = {};
    const fields = [
      'roomAssignmentRequiredAtCheckin', 'autoAssignOnCheckin',
      'allowPreAssignment', 'allowRoomMovesAfterCheckin',
      'housekeepingEnforcement', 'overbookingMode',
      'overbookingBuffer', 'overbookingBufferPct',
      'tentativeConsumesInventory', 'holdConsumesInventory',
    ];
    for (const f of fields) {
      if (params.dto[f] !== undefined) updateData[f] = params.dto[f];
    }

    const updated = await this.inventoryStrategyModel.upsert({
      where: { propertyId: params.propertyId },
      update: updateData,
      create: { propertyId: params.propertyId, ...updateData },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'INVENTORY_STRATEGY_UPDATED',
      entityType: 'inventory_strategy',
      entityId: params.propertyId,
      beforeState: before as any,
      afterState: updated as any,
    });

    return updated;
  }
}
