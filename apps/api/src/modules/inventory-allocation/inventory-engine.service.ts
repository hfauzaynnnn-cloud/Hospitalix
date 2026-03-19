import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// ── Result types ─────────────────────────────────────────

export interface DailyInventory {
  date: string;
  roomTypeId: string;
  roomTypeCode: string;
  roomTypeName: string;
  totalPhysical: number;
  inactive: number;
  oooRooms: number;
  oosRooms: number;
  roomBlocked: number;
  inventoryBlocked: number;
  reserved: number;
  occupied: number;
  totalBlocked: number;
  sellable: number;
  remaining: number;
  overbookedBy: number;
  overbookingCapacity: number;
  withinOverbookingPolicy: boolean;
  reasons: string[];
}

export interface AvailabilityQuery {
  propertyId: string;
  startDate: string;
  endDate: string;
  roomTypeId?: string;
}

@Injectable()
export class InventoryEngineService {
  private readonly logger = new Logger(InventoryEngineService.name);

  constructor(private readonly prisma: PrismaService) {}

  private get roomBlockModel() { return (this.prisma as any).roomBlock; }
  private get inventoryBlockModel() { return (this.prisma as any).inventoryBlock; }
  private get inventoryStrategyModel() { return (this.prisma as any).inventoryStrategy; }
  private get roomAssignmentModel() { return (this.prisma as any).roomAssignment; }

  /**
   * Resolve daily inventory for each room type across a date range.
   *
   * Formula per date:
   *   totalPhysical = active rooms of type
   *   inactive = total rooms - active rooms
   *   oooRooms = rooms with active OOO block on this date
   *   oosRooms = rooms with active OOS block on this date
   *   roomBlocked = rooms with any other active block on this date
   *   inventoryBlocked = sum of InventoryBlock quantities for this type/date
   *   reserved = reservationRooms for confirmed/checked_in (+ tentative/new if strategy says so)
   *   occupied = reservationRooms for checked_in status
   *   totalBlocked = oooRooms + oosRooms + roomBlocked + inventoryBlocked
   *   sellable = totalPhysical - totalBlocked + overbookingCapacity
   *   remaining = sellable - reserved
   *   overbookedBy = max(0, reserved - (totalPhysical - totalBlocked))
   */
  async resolveInventory(query: AvailabilityQuery): Promise<DailyInventory[]> {
    const start = new Date(query.startDate);
    const end = new Date(query.endDate);

    const strategy = await this.loadStrategy(query.propertyId);

    // Determine which reservation statuses consume inventory
    const consumingStatuses = ['confirmed', 'checked_in'];
    if (strategy.tentativeConsumesInventory) consumingStatuses.push('tentative');
    if (strategy.holdConsumesInventory) consumingStatuses.push('new');

    // Fetch room types
    const roomTypes = query.roomTypeId
      ? await this.prisma.roomType.findMany({
          where: { id: query.roomTypeId, propertyId: query.propertyId, isActive: true },
        })
      : await this.prisma.roomType.findMany({
          where: { propertyId: query.propertyId, isActive: true },
          orderBy: { sortOrder: 'asc' },
        });

    const results: DailyInventory[] = [];

    for (const rt of roomTypes) {
      // Total physical rooms (all, regardless of active)
      const allRooms = await this.prisma.room.findMany({
        where: { propertyId: query.propertyId, roomTypeId: rt.id },
        select: { id: true, isActive: true },
      });
      const totalAll = allRooms.length;
      const activeRooms = allRooms.filter((r: any) => r.isActive);
      const totalPhysical = activeRooms.length;
      const inactive = totalAll - totalPhysical;
      const activeRoomIds = activeRooms.map((r: any) => r.id);

      // Overbooking capacity
      const overbookingCapacity = this.calculateOverbookingCapacity(
        totalPhysical,
        strategy,
      );

      const cursor = new Date(start);
      while (cursor <= end) {
        const dateStr = cursor.toISOString().substring(0, 10);
        const dateObj = new Date(dateStr);
        const reasons: string[] = [];

        // Count OOO rooms
        const oooBlocks = await this.roomBlockModel.findMany({
          where: {
            roomId: { in: activeRoomIds },
            blockType: 'out_of_order',
            isActive: true,
            startDate: { lte: dateObj },
            endDate: { gte: dateObj },
          },
          select: { roomId: true },
          distinct: ['roomId'],
        });
        const oooRooms = oooBlocks.length;
        if (oooRooms > 0) reasons.push(`${oooRooms} rooms OOO`);

        // Count OOS rooms
        const oosBlocks = await this.roomBlockModel.findMany({
          where: {
            roomId: { in: activeRoomIds },
            blockType: 'out_of_service',
            isActive: true,
            startDate: { lte: dateObj },
            endDate: { gte: dateObj },
          },
          select: { roomId: true },
          distinct: ['roomId'],
        });
        const oosRooms = oosBlocks.length;
        if (oosRooms > 0) reasons.push(`${oosRooms} rooms OOS`);

        // Count other room-level blocks (maintenance, owner, event, etc.)
        const otherBlocks = await this.roomBlockModel.findMany({
          where: {
            roomId: { in: activeRoomIds },
            blockType: { notIn: ['out_of_order', 'out_of_service'] },
            isActive: true,
            startDate: { lte: dateObj },
            endDate: { gte: dateObj },
          },
          select: { roomId: true },
          distinct: ['roomId'],
        });
        const roomBlocked = otherBlocks.length;
        if (roomBlocked > 0) reasons.push(`${roomBlocked} rooms blocked`);

        // Count inventory-level blocks
        const invBlocks = await this.inventoryBlockModel.findMany({
          where: {
            propertyId: query.propertyId,
            isActive: true,
            startDate: { lte: dateObj },
            endDate: { gte: dateObj },
            OR: [
              { roomTypeId: rt.id },
              { roomTypeId: null },
            ],
          },
        });

        let inventoryBlocked = 0;
        let hasStopSell = false;
        for (const ib of invBlocks) {
          if (ib.blockType === 'stop_sell') {
            hasStopSell = true;
            inventoryBlocked = totalPhysical; // stop sell = all inventory blocked
            reasons.push(`Stop-sell: ${ib.name}`);
          } else {
            inventoryBlocked += ib.quantity;
            reasons.push(`Block: ${ib.name} (${ib.quantity})`);
          }
        }

        // Count reserved rooms (reservation consumption)
        const reserved = await this.prisma.reservationRoom.count({
          where: {
            roomTypeId: rt.id,
            reservation: {
              propertyId: query.propertyId,
              status: { in: consumingStatuses as any },
              arrivalDate: { lte: dateObj },
              departureDate: { gt: dateObj },
            },
          },
        });

        // Count occupied (checked_in only)
        const occupied = await this.prisma.reservationRoom.count({
          where: {
            roomTypeId: rt.id,
            reservation: {
              propertyId: query.propertyId,
              status: 'checked_in',
              arrivalDate: { lte: dateObj },
              departureDate: { gt: dateObj },
            },
          },
        });

        const totalBlockedCount = oooRooms + oosRooms + roomBlocked + inventoryBlocked;
        const baseCapacity = totalPhysical - totalBlockedCount;
        const sellable = hasStopSell ? 0 : Math.max(0, baseCapacity + overbookingCapacity);
        const remaining = sellable - reserved;
        const overbookedBy = Math.max(0, reserved - Math.max(0, baseCapacity));

        if (overbookedBy > 0) reasons.push(`Overbooked by ${overbookedBy}`);

        const withinOverbookingPolicy =
          overbookedBy === 0 || overbookedBy <= overbookingCapacity;

        results.push({
          date: dateStr,
          roomTypeId: rt.id,
          roomTypeCode: rt.code,
          roomTypeName: rt.name,
          totalPhysical,
          inactive,
          oooRooms,
          oosRooms,
          roomBlocked,
          inventoryBlocked,
          reserved,
          occupied,
          totalBlocked: totalBlockedCount,
          sellable,
          remaining,
          overbookedBy,
          overbookingCapacity,
          withinOverbookingPolicy,
          reasons,
        });

        cursor.setDate(cursor.getDate() + 1);
      }
    }

    return results;
  }

  /**
   * Get candidate physical rooms for assignment on a given date range.
   */
  async getCandidateRooms(params: {
    propertyId: string;
    roomTypeId: string;
    arrivalDate: string;
    departureDate: string;
    preferredFeatures?: string[];
  }) {
    const arrival = new Date(params.arrivalDate);
    const departure = new Date(params.departureDate);

    // Get all active rooms of this type
    const rooms = await this.prisma.room.findMany({
      where: {
        propertyId: params.propertyId,
        roomTypeId: params.roomTypeId,
        isActive: true,
      },
      orderBy: { number: 'asc' },
    });

    const candidates: Array<{
      roomId: string;
      roomNumber: string;
      status: string;
      features: string[];
      eligible: boolean;
      reasons: string[];
      featureScore: number;
    }> = [];

    for (const room of rooms) {
      const reasons: string[] = [];
      let eligible = true;

      // Check for blocking overlaps
      const blocks = await this.roomBlockModel.findMany({
        where: {
          roomId: room.id,
          isActive: true,
          startDate: { lt: departure },
          endDate: { gt: arrival },
        },
      });
      if (blocks.length > 0) {
        eligible = false;
        reasons.push(`Blocked: ${blocks.map((b: any) => b.blockType).join(', ')}`);
      }

      // Check for overlapping assignments
      const existingAssignments = await this.roomAssignmentModel.findMany({
        where: {
          roomId: room.id,
          isCurrentAssignment: true,
          status: { in: ['preassigned', 'assigned', 'checked_in_room'] },
        },
      });

      for (const a of existingAssignments) {
        // Get the reservation room to check date overlap
        const resRoom = await this.prisma.reservationRoom.findUnique({
          where: { id: a.reservationRoomId },
          include: { reservation: { select: { arrivalDate: true, departureDate: true, status: true } } },
        });
        if (resRoom) {
          const resArrival = new Date(resRoom.reservation.arrivalDate);
          const resDeparture = new Date(resRoom.reservation.departureDate);
          if (resArrival < departure && resDeparture > arrival) {
            eligible = false;
            reasons.push('Overlapping assignment');
            break;
          }
        }
      }

      // Check room status
      if (room.status === 'out_of_order' || room.status === 'out_of_service') {
        eligible = false;
        reasons.push(`Room status: ${room.status}`);
      }

      // Feature score
      let featureScore = 0;
      if (params.preferredFeatures?.length) {
        const roomFeatures = (room as any).features ?? [];
        for (const pf of params.preferredFeatures) {
          if (roomFeatures.includes(pf)) featureScore++;
        }
      }

      candidates.push({
        roomId: room.id,
        roomNumber: room.number,
        status: room.status,
        features: (room as any).features ?? [],
        eligible,
        reasons,
        featureScore,
      });
    }

    return candidates;
  }

  // ── Helpers ─────────────────────────────────────────────

  async loadStrategy(propertyId: string) {
    const strat = await this.inventoryStrategyModel.findUnique?.({ where: { propertyId } })
      .catch(() => null);
    return {
      roomAssignmentRequiredAtCheckin: strat?.roomAssignmentRequiredAtCheckin ?? true,
      autoAssignOnCheckin: strat?.autoAssignOnCheckin ?? false,
      allowPreAssignment: strat?.allowPreAssignment ?? true,
      allowRoomMovesAfterCheckin: strat?.allowRoomMovesAfterCheckin ?? true,
      housekeepingEnforcement: strat?.housekeepingEnforcement ?? true,
      overbookingMode: strat?.overbookingMode ?? 'none',
      overbookingBuffer: strat?.overbookingBuffer ?? 0,
      overbookingBufferPct: strat?.overbookingBufferPct ? Number(strat.overbookingBufferPct) : 0,
      tentativeConsumesInventory: strat?.tentativeConsumesInventory ?? false,
      holdConsumesInventory: strat?.holdConsumesInventory ?? false,
    };
  }

  private calculateOverbookingCapacity(
    totalPhysical: number,
    strategy: any,
  ): number {
    switch (strategy.overbookingMode) {
      case 'fixed_buffer':
        return strategy.overbookingBuffer;
      case 'percentage_buffer':
        return Math.floor(totalPhysical * strategy.overbookingBufferPct / 100);
      case 'none':
      default:
        return 0;
    }
  }
}
