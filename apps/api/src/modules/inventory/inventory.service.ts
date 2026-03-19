import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateRoomTypeDto } from './dto/create-room-type.dto';
import { CreateRoomDto } from './dto/create-room.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Room Types ──────────────────────────────────────────────

  async createRoomType(params: {
    dto: CreateRoomTypeDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.prisma.roomType.findUnique({
      where: {
        uq_room_type_property_code: {
          propertyId: params.propertyId,
          code: params.dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException({
        code: 'INV_001',
        message: `Room type code '${params.dto.code}' already exists`,
      });
    }

    const roomType = await this.prisma.roomType.create({
      data: {
        propertyId: params.propertyId,
        code: params.dto.code,
        name: params.dto.name,
        description: params.dto.description,
        baseOccupancy: params.dto.baseOccupancy ?? 2,
        maxOccupancy: params.dto.maxOccupancy ?? 2,
        maxAdults: params.dto.maxAdults ?? 2,
        maxChildren: params.dto.maxChildren ?? 1,
        baseRate: params.dto.baseRate ?? 0,
        extraAdultRate: params.dto.extraAdultRate ?? 0,
        extraChildRate: params.dto.extraChildRate ?? 0,
        isActive: params.dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_TYPE_CREATED',
      entityType: 'room_type',
      entityId: roomType.id,
      afterState: roomType as unknown as Record<string, unknown>,
    });

    return roomType;
  }

  async listRoomTypes(propertyId: string) {
    return this.prisma.roomType.findMany({
      where: { propertyId },
      include: { rooms: { select: { id: true, number: true, status: true, isActive: true } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async getRoomType(id: string, propertyId: string) {
    const rt = await this.prisma.roomType.findFirst({
      where: { id, propertyId },
      include: { rooms: true },
    });
    if (!rt) throw new NotFoundException('Room type not found');
    return rt;
  }

  // ── Rooms ──────────────────────────────────────────────────

  async createRoom(params: {
    dto: CreateRoomDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const roomType = await this.prisma.roomType.findFirst({
      where: { id: params.dto.roomTypeId, propertyId: params.propertyId },
    });
    if (!roomType) {
      throw new NotFoundException('Room type not found for this property');
    }

    const existing = await this.prisma.room.findUnique({
      where: {
        uq_room_property_number: {
          propertyId: params.propertyId,
          number: params.dto.number,
        },
      },
    });
    if (existing) {
      throw new ConflictException({
        code: 'INV_002',
        message: `Room number '${params.dto.number}' already exists`,
      });
    }

    const room = await this.prisma.room.create({
      data: {
        propertyId: params.propertyId,
        roomTypeId: params.dto.roomTypeId,
        number: params.dto.number,
        floor: params.dto.floor,
        isActive: params.dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_CREATED',
      entityType: 'room',
      entityId: room.id,
      afterState: room as unknown as Record<string, unknown>,
    });

    return room;
  }

  async listRooms(propertyId: string, roomTypeId?: string) {
    return this.prisma.room.findMany({
      where: {
        propertyId,
        ...(roomTypeId ? { roomTypeId } : {}),
      },
      include: { roomType: { select: { id: true, code: true, name: true } } },
      orderBy: { number: 'asc' },
    });
  }

  /** Count active physical rooms per room type for a property */
  async countPhysicalRoomsByType(propertyId: string): Promise<Map<string, number>> {
    const counts = await this.prisma.room.groupBy({
      by: ['roomTypeId'],
      where: { propertyId, isActive: true },
      _count: { id: true },
    });
    const map = new Map<string, number>();
    for (const c of counts) {
      map.set(c.roomTypeId, c._count.id);
    }
    return map;
  }
}
