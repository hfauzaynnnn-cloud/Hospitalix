import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RoomReadinessService, RoomReadinessResult } from './room-readiness.service';
import { RoomClassification } from './dto/planning-board.dto';
import { HousekeepingTaskStatus } from '@hospitalix/prisma';

export interface RoomDailyClassification {
  roomId: string;
  roomNumber: string;
  floor: string | null;
  zone: string | null;
  wing: string | null;
  classification: RoomClassification;
  readiness: RoomReadinessResult;
  reservationId: string | null;
  guestName: string | null;
  departureDate: Date | null;
  tasksSummary: {
    pending: number;
    inProgress: number;
    completed: number;
  };
}

export interface PlanningBoardResult {
  propertyId: string;
  businessDate: string;
  summary: Record<string, number>;
  rooms: RoomDailyClassification[];
}

@Injectable()
export class HousekeepingPlanningService {
  private readonly logger = new Logger(HousekeepingPlanningService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roomReadiness: RoomReadinessService,
  ) {}

  // ── Daily planning board ───────────────────────────────────

  async getPlanningBoard(params: {
    propertyId: string;
    date?: string;
    floor?: string;
    zone?: string;
    wing?: string;
    assigneeUserId?: string;
  }): Promise<PlanningBoardResult> {
    const businessDate = params.date
      ? new Date(params.date)
      : await this.getBusinessDate(params.propertyId);
    const bdStr = businessDate.toISOString().slice(0, 10);

    // Get all room readiness states
    const allReadiness = await this.roomReadiness.resolveAllRoomReadiness(params.propertyId);

    // Filter by location if requested
    let filtered = allReadiness;
    if (params.floor) filtered = filtered.filter(r => r.floor === params.floor);
    if (params.zone) filtered = filtered.filter(r => r.zone === params.zone);
    if (params.wing) filtered = filtered.filter(r => r.wing === params.wing);

    // Load reservations that overlap this date
    const reservations = await this.prisma.reservation.findMany({
      where: {
        propertyId: params.propertyId,
        status: { in: ['checked_in', 'confirmed'] },
        arrivalDate: { lte: businessDate },
        departureDate: { gte: businessDate },
      },
      include: {
        rooms: { select: { roomId: true } },
        guestProfile: { select: { firstName: true, lastName: true } },
      },
    });

    // Build room → reservation map
    const roomReservationMap = new Map<string, any>();
    for (const res of reservations) {
      for (const rr of res.rooms) {
        if (rr.roomId) roomReservationMap.set(rr.roomId, res);
      }
    }

    // Load tasks for the date
    const taskWhere: any = {
      propertyId: params.propertyId,
      businessDate,
    };
    if (params.assigneeUserId) taskWhere.assigneeUserId = params.assigneeUserId;

    const tasks = await this.prisma.housekeepingTask.findMany({
      where: taskWhere,
      select: { roomId: true, status: true },
    });

    // Build room → task summary map
    const roomTaskMap = new Map<string, { pending: number; inProgress: number; completed: number }>();
    for (const t of tasks) {
      if (!roomTaskMap.has(t.roomId)) {
        roomTaskMap.set(t.roomId, { pending: 0, inProgress: 0, completed: 0 });
      }
      const summary = roomTaskMap.get(t.roomId)!;
      const s = t.status as string;
      if (s === 'pending' || s === 'assigned') summary.pending++;
      else if (s === 'in_progress') summary.inProgress++;
      else if (s === 'completed' || s === 'inspected') summary.completed++;
    }

    // Classify each room
    const rooms: RoomDailyClassification[] = [];
    const summaryCount: Record<string, number> = {};

    for (const readiness of filtered) {
      const reservation = roomReservationMap.get(readiness.roomId);
      const classification = this.classifyRoom(readiness, reservation, businessDate);

      summaryCount[classification] = (summaryCount[classification] ?? 0) + 1;

      rooms.push({
        roomId: readiness.roomId,
        roomNumber: readiness.roomNumber,
        floor: readiness.floor,
        zone: readiness.zone,
        wing: readiness.wing,
        classification,
        readiness,
        reservationId: reservation?.id ?? null,
        guestName: reservation
          ? `${reservation.guestProfile.firstName} ${reservation.guestProfile.lastName}`
          : null,
        departureDate: reservation?.departureDate ?? null,
        tasksSummary: roomTaskMap.get(readiness.roomId) ?? { pending: 0, inProgress: 0, completed: 0 },
      });
    }

    return {
      propertyId: params.propertyId,
      businessDate: bdStr,
      summary: summaryCount,
      rooms,
    };
  }

  // ── Stayover / Departure / Vacant classification ───────────

  async getDailyClassification(params: {
    propertyId: string;
    date?: string;
  }): Promise<{ classifications: Record<string, RoomDailyClassification[]>; summary: Record<string, number> }> {
    const board = await this.getPlanningBoard({
      propertyId: params.propertyId,
      date: params.date,
    });

    const grouped: Record<string, RoomDailyClassification[]> = {};
    for (const room of board.rooms) {
      const key = room.classification;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(room);
    }

    return { classifications: grouped, summary: board.summary };
  }

  // ── Staff workload summary ─────────────────────────────────

  async getStaffWorkload(params: {
    propertyId: string;
    date?: string;
  }) {
    const businessDate = params.date
      ? new Date(params.date)
      : await this.getBusinessDate(params.propertyId);

    const tasks = await this.prisma.housekeepingTask.findMany({
      where: {
        propertyId: params.propertyId,
        scheduledDate: businessDate,
        assigneeUserId: { not: null },
      },
      select: {
        assigneeUserId: true,
        status: true,
        taskType: true,
        priority: true,
      },
    });

    const workload = new Map<string, {
      assigneeUserId: string;
      pending: number;
      inProgress: number;
      completed: number;
      total: number;
    }>();

    for (const t of tasks) {
      const uid = t.assigneeUserId!;
      if (!workload.has(uid)) {
        workload.set(uid, { assigneeUserId: uid, pending: 0, inProgress: 0, completed: 0, total: 0 });
      }
      const w = workload.get(uid)!;
      w.total++;
      const s = t.status as string;
      if (s === 'pending' || s === 'assigned') w.pending++;
      else if (s === 'in_progress') w.inProgress++;
      else if (s === 'completed' || s === 'inspected') w.completed++;
    }

    return Array.from(workload.values());
  }

  // ── Private ────────────────────────────────────────────────

  private classifyRoom(
    readiness: RoomReadinessResult,
    reservation: any | undefined,
    businessDate: Date,
  ): RoomClassification {
    const bdStr = businessDate.toISOString().slice(0, 10);

    // Maintenance / blocks take priority
    if (readiness.computedReadiness === 'out_of_order') return RoomClassification.out_of_order;
    if (readiness.computedReadiness === 'out_of_service') return RoomClassification.out_of_service;
    if (readiness.computedReadiness === 'maintenance_in_progress' || readiness.computedReadiness === 'maintenance_pending') {
      return RoomClassification.maintenance_blocked;
    }
    if (readiness.computedReadiness === 'do_not_disturb') return RoomClassification.do_not_disturb;
    if (readiness.computedReadiness === 'sleep_out') return RoomClassification.sleep_out;

    if (reservation) {
      const depStr = reservation.departureDate instanceof Date
        ? reservation.departureDate.toISOString().slice(0, 10)
        : String(reservation.departureDate).slice(0, 10);

      if (reservation.status === 'checked_in') {
        if (depStr === bdStr) return RoomClassification.expected_departure;
        return RoomClassification.occupied_stayover;
      }
    }

    // No reservation → vacant room
    if (readiness.physicalStatus === 'dirty') {
      // Was it recently checked out?
      if (readiness.isOccupied) return RoomClassification.occupied_stayover;
      return RoomClassification.checked_out_dirty;
    }

    if (readiness.computedReadiness === 'ready_for_checkin' || readiness.physicalStatus === 'inspected') {
      return RoomClassification.inspected_ready;
    }

    if (readiness.physicalStatus === 'clean') return RoomClassification.vacant_clean;

    return RoomClassification.vacant_dirty;
  }

  private async getBusinessDate(propertyId: string): Promise<Date> {
    const bd = await this.prisma.businessDateControl.findUnique({ where: { propertyId } });
    return bd?.currentBusinessDate ?? new Date(new Date().toISOString().slice(0, 10));
  }
}
