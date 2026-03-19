import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  RoomReadinessState,
  CHECKIN_ELIGIBLE_STATES,
  AUTO_ASSIGN_ELIGIBLE_STATES,
  BLOCKED_FROM_SALE_STATES,
} from './dto/room-readiness.dto';

// Valid room-status transitions: from → allowed targets
const VALID_ROOM_TRANSITIONS: Record<string, string[]> = {
  dirty: ['pickup', 'clean', 'out_of_service', 'out_of_order', 'do_not_disturb', 'sleep_out'],
  pickup: ['clean', 'dirty', 'out_of_service', 'out_of_order'],
  clean: ['inspected', 'dirty', 'out_of_service', 'out_of_order', 'do_not_disturb'],
  inspected: ['dirty', 'clean', 'out_of_service', 'out_of_order'],
  out_of_service: ['dirty', 'clean', 'inspected'],
  out_of_order: ['dirty', 'clean'],
  do_not_disturb: ['dirty', 'clean', 'pickup'],
  sleep_out: ['dirty', 'clean', 'pickup'],
};

export interface RoomReadinessResult {
  roomId: string;
  roomNumber: string;
  floor: string | null;
  zone: string | null;
  wing: string | null;
  physicalStatus: string;
  computedReadiness: RoomReadinessState;
  isCheckinEligible: boolean;
  isAutoAssignEligible: boolean;
  isBlockedFromSale: boolean;
  isAssignable: boolean;
  hasActiveMaintenanceTicket: boolean;
  hasActiveRoomBlock: boolean;
  isOccupied: boolean;
}

export interface HousekeepingStrategyDefaults {
  inspectionRequiredBeforeReady: boolean;
  allowCheckinCleanNotInspected: boolean;
  allowCheckinDirtyWithOverride: boolean;
}

@Injectable()
export class RoomReadinessService {
  private readonly logger = new Logger(RoomReadinessService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Load strategy (or defaults) ────────────────────────────

  async loadStrategy(propertyId: string): Promise<HousekeepingStrategyDefaults> {
    const strategy = await (this.prisma as any).housekeepingStrategy?.findUnique?.({
      where: { propertyId },
    });
    return {
      inspectionRequiredBeforeReady: strategy?.inspectionRequiredBeforeReady ?? true,
      allowCheckinCleanNotInspected: strategy?.allowCheckinCleanNotInspected ?? false,
      allowCheckinDirtyWithOverride: strategy?.allowCheckinDirtyWithOverride ?? false,
    };
  }

  // ── Resolve readiness for a single room ────────────────────

  async resolveRoomReadiness(
    roomId: string,
    propertyId: string,
  ): Promise<RoomReadinessResult> {
    const room = await this.prisma.room.findFirst({
      where: { id: roomId, propertyId },
      include: { roomType: { select: { code: true, name: true } } },
    });
    if (!room) throw new NotFoundException('Room not found');

    return this.computeReadiness(room, propertyId);
  }

  // ── Resolve readiness for all rooms in a property ──────────

  async resolveAllRoomReadiness(propertyId: string): Promise<RoomReadinessResult[]> {
    const rooms = await this.prisma.room.findMany({
      where: { propertyId, isActive: true },
      include: { roomType: { select: { code: true, name: true } } },
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
    });

    const results: RoomReadinessResult[] = [];
    for (const room of rooms) {
      results.push(await this.computeReadiness(room, propertyId));
    }
    return results;
  }

  // ── Check if a room is eligible for check-in ──────────────

  async isCheckinEligible(
    roomId: string,
    propertyId: string,
  ): Promise<{ eligible: boolean; readiness: RoomReadinessState; reason?: string }> {
    const result = await this.resolveRoomReadiness(roomId, propertyId);
    const strategy = await this.loadStrategy(propertyId);

    if (result.isCheckinEligible) {
      return { eligible: true, readiness: result.computedReadiness };
    }

    // Check soft overrides
    if (result.computedReadiness === RoomReadinessState.clean && strategy.allowCheckinCleanNotInspected) {
      return { eligible: true, readiness: result.computedReadiness, reason: 'clean_without_inspection' };
    }

    if (
      (result.computedReadiness === RoomReadinessState.dirty ||
       result.computedReadiness === RoomReadinessState.occupied_dirty) &&
      strategy.allowCheckinDirtyWithOverride
    ) {
      return { eligible: false, readiness: result.computedReadiness, reason: 'dirty_override_available' };
    }

    return {
      eligible: false,
      readiness: result.computedReadiness,
      reason: `Room is ${result.computedReadiness}`,
    };
  }

  // ── Update room status with validation + history ───────────

  async updateRoomStatus(params: {
    roomId: string;
    propertyId: string;
    newStatus: string;
    actorUserId: string;
    reason?: string;
    isOverride?: boolean;
  }) {
    const room = await this.prisma.room.findFirst({
      where: { id: params.roomId, propertyId: params.propertyId },
    });
    if (!room) throw new NotFoundException({ code: 'HK_010', message: 'Room not found for this property' });

    const currentStatus = room.status;

    if (!params.isOverride) {
      const allowed = VALID_ROOM_TRANSITIONS[currentStatus];
      if (!allowed || !allowed.includes(params.newStatus)) {
        throw new BadRequestException({
          code: 'HK_011',
          message: `Invalid room status transition: ${currentStatus} → ${params.newStatus}`,
        });
      }
    }

    const updated = await this.prisma.room.update({
      where: { id: room.id },
      data: { status: params.newStatus as any },
    });

    // Record history
    await (this.prisma as any).roomStatusHistory?.create?.({
      data: {
        roomId: room.id,
        propertyId: params.propertyId,
        fromStatus: currentStatus,
        toStatus: params.newStatus,
        reason: params.reason ?? (params.isOverride ? 'override' : null),
        changedByUserId: params.actorUserId,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: params.isOverride ? 'ROOM_STATUS_OVERRIDE' : 'ROOM_STATUS_CHANGED',
      entityType: 'room',
      entityId: room.id,
      beforeState: { status: currentStatus },
      afterState: { status: params.newStatus, reason: params.reason },
    });

    return updated;
  }

  // ── Override room readiness (requires permission) ──────────

  async overrideRoomReadiness(params: {
    roomId: string;
    propertyId: string;
    newStatus: string;
    reason: string;
    actorUserId: string;
  }) {
    return this.updateRoomStatus({
      roomId: params.roomId,
      propertyId: params.propertyId,
      newStatus: params.newStatus,
      actorUserId: params.actorUserId,
      reason: params.reason,
      isOverride: true,
    });
  }

  // ── Private: compute readiness combining HK + maintenance + blocks ──

  private async computeReadiness(room: any, propertyId: string): Promise<RoomReadinessResult> {
    const strategy = await this.loadStrategy(propertyId);
    const physicalStatus: string = room.status;

    // Check for active maintenance tickets on this room
    const activeMaintenanceTickets = await (this.prisma as any).maintenanceTicket?.findMany?.({
      where: {
        roomId: room.id,
        propertyId,
        status: { in: ['reported', 'acknowledged', 'in_progress', 'waiting_parts'] },
      },
    }) ?? [];
    const hasActiveMaintenanceTicket = activeMaintenanceTickets.length > 0;

    // Check for active room blocks
    const today = new Date();
    const activeBlocks = await (this.prisma as any).roomBlock?.findMany?.({
      where: {
        roomId: room.id,
        isActive: true,
        startDate: { lte: today },
        endDate: { gte: today },
      },
    }) ?? [];
    const hasActiveRoomBlock = activeBlocks.length > 0;
    const hasOOO = activeBlocks.some((b: any) => b.blockType === 'out_of_order');
    const hasOOS = activeBlocks.some((b: any) => b.blockType === 'out_of_service');
    const hasMaintBlock = activeBlocks.some((b: any) => b.blockType === 'maintenance');

    // Check occupancy: is there a checked-in reservation using this room?
    const occupiedAssignment = await (this.prisma as any).roomAssignment?.findFirst?.({
      where: {
        roomId: room.id,
        isCurrentAssignment: true,
        status: 'checked_in_room',
      },
    });
    const isOccupied = !!occupiedAssignment;

    // Compute readiness state
    let computedReadiness: RoomReadinessState;

    if (hasOOO || physicalStatus === 'out_of_order') {
      computedReadiness = RoomReadinessState.out_of_order;
    } else if (hasOOS || physicalStatus === 'out_of_service') {
      computedReadiness = RoomReadinessState.out_of_service;
    } else if (hasMaintBlock || (hasActiveMaintenanceTicket && activeMaintenanceTickets.some((t: any) => t.status === 'in_progress'))) {
      computedReadiness = RoomReadinessState.maintenance_in_progress;
    } else if (hasActiveMaintenanceTicket) {
      computedReadiness = RoomReadinessState.maintenance_pending;
    } else if (physicalStatus === 'do_not_disturb') {
      computedReadiness = RoomReadinessState.do_not_disturb;
    } else if (physicalStatus === 'sleep_out') {
      computedReadiness = RoomReadinessState.sleep_out;
    } else if (isOccupied) {
      computedReadiness = physicalStatus === 'clean' || physicalStatus === 'inspected'
        ? RoomReadinessState.occupied_clean
        : RoomReadinessState.occupied_dirty;
    } else if (physicalStatus === 'inspected') {
      computedReadiness = RoomReadinessState.ready_for_checkin;
    } else if (physicalStatus === 'clean' && !strategy.inspectionRequiredBeforeReady) {
      computedReadiness = RoomReadinessState.ready_for_checkin;
    } else if (physicalStatus === 'clean') {
      computedReadiness = RoomReadinessState.clean;
    } else if (physicalStatus === 'pickup') {
      computedReadiness = RoomReadinessState.pickup;
    } else {
      computedReadiness = RoomReadinessState.dirty;
    }

    const isCheckinEligible = CHECKIN_ELIGIBLE_STATES.includes(computedReadiness);
    const isAutoAssignEligible = AUTO_ASSIGN_ELIGIBLE_STATES.includes(computedReadiness);
    const isBlockedFromSale = BLOCKED_FROM_SALE_STATES.includes(computedReadiness);

    return {
      roomId: room.id,
      roomNumber: room.number,
      floor: room.floor,
      zone: room.zone,
      wing: room.wing,
      physicalStatus,
      computedReadiness,
      isCheckinEligible,
      isAutoAssignEligible,
      isBlockedFromSale,
      isAssignable: !isBlockedFromSale,
      hasActiveMaintenanceTicket,
      hasActiveRoomBlock,
      isOccupied,
    };
  }
}
