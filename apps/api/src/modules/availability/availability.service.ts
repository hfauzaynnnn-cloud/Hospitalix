import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface AvailabilityResult {
  roomTypeId: string;
  roomTypeCode: string;
  roomTypeName: string;
  date: string;
  totalPhysical: number;
  blocked: number;
  occupied: number;
  available: number;
}

@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Dynamically calculates availability per the spec:
   * Available = Total Physical Rooms (active) - Blocked - Occupied (confirmed + checked_in)
   *
   * Does NOT store a flat counter — always computed on the fly.
   */
  async getAvailability(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
    roomTypeId?: string;
    adults?: number;
    children?: number;
  }): Promise<AvailabilityResult[]> {
    const start = new Date(params.startDate);
    const end = new Date(params.endDate);

    if (end < start) {
      throw new BadRequestException({
        code: 'AVAIL_001',
        message: 'endDate must be >= startDate',
      });
    }

    // Fetch room types
    const roomTypes = params.roomTypeId
      ? await this.prisma.roomType.findMany({
          where: { id: params.roomTypeId, propertyId: params.propertyId, isActive: true },
        })
      : await this.prisma.roomType.findMany({
          where: { propertyId: params.propertyId, isActive: true },
          orderBy: { sortOrder: 'asc' },
        });

    // Filter by occupancy if specified
    const filteredTypes = roomTypes.filter((rt) => {
      if (params.adults && rt.maxAdults < params.adults) return false;
      if (params.children !== undefined && rt.maxChildren < params.children) return false;
      if (
        params.adults &&
        params.children !== undefined &&
        rt.maxOccupancy < params.adults + params.children
      )
        return false;
      return true;
    });

    const results: AvailabilityResult[] = [];

    for (const rt of filteredTypes) {
      // Total physical rooms (active)
      const totalPhysical = await this.prisma.room.count({
        where: { propertyId: params.propertyId, roomTypeId: rt.id, isActive: true },
      });

      // Per-date availability
      const cursor = new Date(start);
      while (cursor <= end) {
        const dateStr = cursor.toISOString().substring(0, 10);
        const dateObj = new Date(dateStr);

        // Count blocked rooms for this room type on this date
        const blocked = await this.countBlockedRooms(rt.id, dateObj);

        // Count occupied rooms (confirmed + checked_in reservations overlapping this date)
        const occupied = await this.countOccupiedRooms(
          params.propertyId,
          rt.id,
          dateObj,
        );

        results.push({
          roomTypeId: rt.id,
          roomTypeCode: rt.code,
          roomTypeName: rt.name,
          date: dateStr,
          totalPhysical,
          blocked,
          occupied,
          available: Math.max(0, totalPhysical - blocked - occupied),
        });

        cursor.setDate(cursor.getDate() + 1);
      }
    }

    return results;
  }

  /**
   * Check if a specific room type has availability for a date range.
   * Returns the minimum available count across all dates in the range.
   */
  async checkAvailability(params: {
    propertyId: string;
    roomTypeId: string;
    startDate: string;
    endDate: string;
    roomsNeeded: number;
  }): Promise<{ available: boolean; minAvailable: number }> {
    const avail = await this.getAvailability({
      propertyId: params.propertyId,
      startDate: params.startDate,
      endDate: params.endDate,
      roomTypeId: params.roomTypeId,
    });

    const minAvailable = avail.reduce(
      (min, a) => Math.min(min, a.available),
      Infinity,
    );

    return {
      available: minAvailable >= params.roomsNeeded,
      minAvailable: minAvailable === Infinity ? 0 : minAvailable,
    };
  }

  private async countBlockedRooms(
    roomTypeId: string,
    date: Date,
  ): Promise<number> {
    // Count rooms of this type that have an active block overlapping this date
    const blockedRooms = await this.prisma.roomBlock.findMany({
      where: {
        room: { roomTypeId },
        startDate: { lte: date },
        endDate: { gte: date },
      },
      select: { roomId: true },
      distinct: ['roomId'],
    });
    return blockedRooms.length;
  }

  private async countOccupiedRooms(
    propertyId: string,
    roomTypeId: string,
    date: Date,
  ): Promise<number> {
    // Count reservation rooms for confirmed/checked_in reservations
    // that overlap this date (arrival <= date < departure)
    const occupied = await this.prisma.reservationRoom.count({
      where: {
        roomTypeId,
        reservation: {
          propertyId,
          status: { in: ['confirmed', 'checked_in'] },
          arrivalDate: { lte: date },
          departureDate: { gt: date },
        },
      },
    });
    return occupied;
  }
}
