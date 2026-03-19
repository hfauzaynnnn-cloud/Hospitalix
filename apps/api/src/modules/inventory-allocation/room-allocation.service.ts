import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InventoryEngineService } from './inventory-engine.service';

@Injectable()
export class RoomAllocationService {
  private readonly logger = new Logger(RoomAllocationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inventoryEngine: InventoryEngineService,
  ) {}

  private get roomBlockModel() { return (this.prisma as any).roomBlock; }
  private get roomAssignmentModel() { return (this.prisma as any).roomAssignment; }
  private get roomMoveModel() { return (this.prisma as any).roomMove; }

  // ── Manual Assignment ───────────────────────────────────

  async assignRoom(params: {
    reservationRoomId: string;
    roomId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const resRoom = await this.prisma.reservationRoom.findUnique({
      where: { id: params.reservationRoomId },
      include: { reservation: true },
    });
    if (!resRoom) throw new NotFoundException('Reservation room not found');
    if (resRoom.reservation.propertyId !== params.propertyId) {
      throw new NotFoundException('Reservation room not found for this property');
    }

    const room = await this.prisma.room.findFirst({
      where: { id: params.roomId, propertyId: params.propertyId },
    });
    if (!room) throw new NotFoundException('Room not found');

    // Validate room type match
    if (room.roomTypeId !== resRoom.roomTypeId) {
      throw new BadRequestException({
        code: 'ALLOC_001',
        message: 'Room type mismatch: room does not match reservation room type',
      });
    }

    // Validate room is active
    if (!room.isActive) {
      throw new BadRequestException({
        code: 'ALLOC_002',
        message: 'Room is inactive and cannot be assigned',
      });
    }

    // Validate no OOO/OOS/block during stay
    await this.validateNoBlockingOverlap(
      room.id,
      resRoom.reservation.arrivalDate,
      resRoom.reservation.departureDate,
    );

    // Validate no conflicting assignment
    await this.validateNoAssignmentConflict(
      room.id,
      params.reservationRoomId,
      resRoom.reservation.arrivalDate,
      resRoom.reservation.departureDate,
    );

    // Check housekeeping enforcement
    const strategy = await this.inventoryEngine.loadStrategy(params.propertyId);
    if (strategy.housekeepingEnforcement) {
      if (room.status === 'out_of_order' || room.status === 'out_of_service') {
        throw new BadRequestException({
          code: 'ALLOC_003',
          message: `Room is ${room.status} and cannot be assigned`,
        });
      }
    }

    // Release any existing current assignment for this reservation room
    await this.releaseCurrentAssignment(params.reservationRoomId, 'reassigned', params.actorUserId, params.propertyId);

    const isCheckedIn = resRoom.reservation.status === 'checked_in';
    const assignmentStatus = isCheckedIn ? 'checked_in_room' : 'assigned';

    const assignment = await this.roomAssignmentModel.create({
      data: {
        propertyId: params.propertyId,
        reservationRoomId: params.reservationRoomId,
        roomId: params.roomId,
        status: assignmentStatus,
        assignedByUserId: params.actorUserId,
        isCurrentAssignment: true,
      },
    });

    // Update reservation room's roomId
    await this.prisma.reservationRoom.update({
      where: { id: params.reservationRoomId },
      data: { roomId: params.roomId },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_ASSIGNED',
      entityType: 'room_assignment',
      entityId: assignment.id,
      afterState: {
        reservationRoomId: params.reservationRoomId,
        roomId: params.roomId,
        status: assignmentStatus,
      },
    });

    return assignment;
  }

  // ── Auto Assignment ─────────────────────────────────────

  async autoAssignRoom(params: {
    reservationRoomId: string;
    propertyId: string;
    actorUserId: string;
    preferredFeatures?: string[];
  }) {
    const resRoom = await this.prisma.reservationRoom.findUnique({
      where: { id: params.reservationRoomId },
      include: { reservation: true },
    });
    if (!resRoom) throw new NotFoundException('Reservation room not found');

    const strategy = await this.inventoryEngine.loadStrategy(params.propertyId);

    const candidates = await this.inventoryEngine.getCandidateRooms({
      propertyId: params.propertyId,
      roomTypeId: resRoom.roomTypeId,
      arrivalDate: resRoom.reservation.arrivalDate.toISOString().substring(0, 10),
      departureDate: resRoom.reservation.departureDate.toISOString().substring(0, 10),
      preferredFeatures: params.preferredFeatures,
    });

    // Filter eligible + sort by housekeeping preference, then feature score
    const eligible = candidates.filter((c) => c.eligible);

    if (eligible.length === 0) {
      throw new BadRequestException({
        code: 'ALLOC_010',
        message: 'No eligible rooms available for auto-assignment',
      });
    }

    // Prefer clean/inspected rooms when housekeeping enforcement is on
    const sorted = eligible.sort((a, b) => {
      if (strategy.housekeepingEnforcement) {
        const statusOrder: Record<string, number> = {
          inspected: 0,
          clean: 1,
          pickup: 2,
          dirty: 3,
        };
        const aOrder = statusOrder[a.status] ?? 99;
        const bOrder = statusOrder[b.status] ?? 99;
        if (aOrder !== bOrder) return aOrder - bOrder;
      }
      // Then by feature score descending
      if (b.featureScore !== a.featureScore) return b.featureScore - a.featureScore;
      return 0;
    });

    // If housekeeping enforcement is on, only allow clean/inspected for auto-assign
    let bestCandidate = sorted[0];
    if (strategy.housekeepingEnforcement) {
      const cleanCandidates = sorted.filter(
        (c) => c.status === 'clean' || c.status === 'inspected',
      );
      if (cleanCandidates.length > 0) {
        bestCandidate = cleanCandidates[0];
      }
      // If no clean rooms, still use best available for manual override scenario
    }

    return this.assignRoom({
      reservationRoomId: params.reservationRoomId,
      roomId: bestCandidate.roomId,
      propertyId: params.propertyId,
      actorUserId: params.actorUserId,
    });
  }

  // ── Unassign ────────────────────────────────────────────

  async unassignRoom(params: {
    reservationRoomId: string;
    propertyId: string;
    actorUserId: string;
    reason?: string;
  }) {
    const current = await this.roomAssignmentModel.findFirst({
      where: {
        reservationRoomId: params.reservationRoomId,
        isCurrentAssignment: true,
      },
    });
    if (!current) {
      throw new NotFoundException('No current room assignment found');
    }

    await this.releaseCurrentAssignment(
      params.reservationRoomId,
      params.reason ?? 'unassigned',
      params.actorUserId,
      params.propertyId,
    );

    // Clear roomId on reservationRoom
    await this.prisma.reservationRoom.update({
      where: { id: params.reservationRoomId },
      data: { roomId: null },
    });

    return { unassigned: true, previousRoomId: current.roomId };
  }

  // ── Room Move ───────────────────────────────────────────

  async moveRoom(params: {
    reservationRoomId: string;
    toRoomId: string;
    propertyId: string;
    actorUserId: string;
    reason?: string;
  }) {
    const resRoom = await this.prisma.reservationRoom.findUnique({
      where: { id: params.reservationRoomId },
      include: { reservation: true },
    });
    if (!resRoom) throw new NotFoundException('Reservation room not found');

    const strategy = await this.inventoryEngine.loadStrategy(params.propertyId);
    const wasCheckedIn = resRoom.reservation.status === 'checked_in';

    if (wasCheckedIn && !strategy.allowRoomMovesAfterCheckin) {
      throw new BadRequestException({
        code: 'ALLOC_020',
        message: 'Room moves after check-in are not allowed by property policy',
      });
    }

    // Get current assignment
    const currentAssignment = await this.roomAssignmentModel.findFirst({
      where: {
        reservationRoomId: params.reservationRoomId,
        isCurrentAssignment: true,
      },
    });
    if (!currentAssignment) {
      throw new BadRequestException({
        code: 'ALLOC_021',
        message: 'No current room assignment to move from',
      });
    }

    const fromRoomId = currentAssignment.roomId;

    if (fromRoomId === params.toRoomId) {
      throw new BadRequestException({
        code: 'ALLOC_022',
        message: 'Cannot move to the same room',
      });
    }

    // Validate target room
    const toRoom = await this.prisma.room.findFirst({
      where: { id: params.toRoomId, propertyId: params.propertyId },
    });
    if (!toRoom) throw new NotFoundException('Target room not found');

    // Check if different room type (upgrade/downgrade)
    const rateImpactReview = toRoom.roomTypeId !== resRoom.roomTypeId;

    // Validate no blocks
    await this.validateNoBlockingOverlap(
      params.toRoomId,
      resRoom.reservation.arrivalDate,
      resRoom.reservation.departureDate,
    );

    // Validate no conflicting assignment on target
    await this.validateNoAssignmentConflict(
      params.toRoomId,
      params.reservationRoomId,
      resRoom.reservation.arrivalDate,
      resRoom.reservation.departureDate,
    );

    // Release old assignment
    await this.releaseCurrentAssignment(
      params.reservationRoomId,
      'moved',
      params.actorUserId,
      params.propertyId,
    );

    // Create new assignment
    const newAssignment = await this.roomAssignmentModel.create({
      data: {
        propertyId: params.propertyId,
        reservationRoomId: params.reservationRoomId,
        roomId: params.toRoomId,
        status: wasCheckedIn ? 'checked_in_room' : 'assigned',
        assignedByUserId: params.actorUserId,
        isCurrentAssignment: true,
      },
    });

    // Update reservation room
    await this.prisma.reservationRoom.update({
      where: { id: params.reservationRoomId },
      data: { roomId: params.toRoomId },
    });

    // Record the move
    const move = await this.roomMoveModel.create({
      data: {
        propertyId: params.propertyId,
        reservationRoomId: params.reservationRoomId,
        fromRoomId,
        toRoomId: params.toRoomId,
        reason: params.reason ?? null,
        wasCheckedIn,
        rateImpactReview,
        movedByUserId: params.actorUserId,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'ROOM_MOVED',
      entityType: 'room_move',
      entityId: move.id,
      afterState: {
        reservationRoomId: params.reservationRoomId,
        fromRoomId,
        toRoomId: params.toRoomId,
        wasCheckedIn,
        rateImpactReview,
        reason: params.reason,
      },
    });

    return { move, newAssignment };
  }

  // ── Release on checkout/cancel/no-show ──────────────────

  async releaseForReservation(params: {
    reservationId: string;
    propertyId: string;
    reason: string;
    actorUserId?: string;
  }) {
    const resRooms = await this.prisma.reservationRoom.findMany({
      where: { reservationId: params.reservationId },
    });

    const released: string[] = [];
    for (const rr of resRooms) {
      const released_ = await this.releaseCurrentAssignment(
        rr.id,
        params.reason,
        params.actorUserId ?? null,
        params.propertyId,
      );
      if (released_) released.push(rr.id);
    }

    return { releasedCount: released.length };
  }

  // ── Move History ────────────────────────────────────────

  async getMoveHistory(reservationRoomId: string) {
    return this.roomMoveModel.findMany({
      where: { reservationRoomId },
      orderBy: { movedAt: 'asc' },
    });
  }

  async getAssignmentHistory(reservationRoomId: string) {
    return this.roomAssignmentModel.findMany({
      where: { reservationRoomId },
      orderBy: { assignedAt: 'asc' },
    });
  }

  // ── Private helpers ─────────────────────────────────────

  private async releaseCurrentAssignment(
    reservationRoomId: string,
    reason: string,
    actorUserId: string | null,
    propertyId: string,
  ): Promise<boolean> {
    const current = await this.roomAssignmentModel.findFirst({
      where: {
        reservationRoomId,
        isCurrentAssignment: true,
      },
    });
    if (!current) return false;

    await this.roomAssignmentModel.update({
      where: { id: current.id },
      data: {
        isCurrentAssignment: false,
        status: reason === 'moved' ? 'moved' : 'released',
        releasedAt: new Date(),
        releaseReason: reason,
      },
    });

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'ROOM_ASSIGNMENT_RELEASED',
      entityType: 'room_assignment',
      entityId: current.id,
      beforeState: { status: current.status, isCurrentAssignment: true },
      afterState: { status: reason === 'moved' ? 'moved' : 'released', isCurrentAssignment: false },
    });

    return true;
  }

  private async validateNoBlockingOverlap(
    roomId: string,
    arrivalDate: Date,
    departureDate: Date,
  ) {
    const blocks = await this.roomBlockModel.findMany({
      where: {
        roomId,
        isActive: true,
        startDate: { lt: departureDate },
        endDate: { gt: arrivalDate },
      },
    });
    if (blocks.length > 0) {
      throw new ConflictException({
        code: 'ALLOC_030',
        message: `Room has active blocks during stay: ${blocks.map((b: any) => b.blockType).join(', ')}`,
      });
    }
  }

  private async validateNoAssignmentConflict(
    roomId: string,
    excludeReservationRoomId: string,
    arrivalDate: Date,
    departureDate: Date,
  ) {
    const existingAssignments = await this.roomAssignmentModel.findMany({
      where: {
        roomId,
        isCurrentAssignment: true,
        status: { in: ['preassigned', 'assigned', 'checked_in_room'] },
        NOT: { reservationRoomId: excludeReservationRoomId },
      },
    });

    for (const a of existingAssignments) {
      const resRoom = await this.prisma.reservationRoom.findUnique({
        where: { id: a.reservationRoomId },
        include: { reservation: { select: { arrivalDate: true, departureDate: true } } },
      });
      if (resRoom) {
        const aArrival = new Date(resRoom.reservation.arrivalDate);
        const aDeparture = new Date(resRoom.reservation.departureDate);
        if (aArrival < departureDate && aDeparture > arrivalDate) {
          throw new ConflictException({
            code: 'ALLOC_031',
            message: 'Room already assigned to another reservation for overlapping dates',
          });
        }
      }
    }
  }
}
