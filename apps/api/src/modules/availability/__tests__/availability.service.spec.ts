import { AvailabilityService } from '../availability.service';

describe('AvailabilityService (unit)', () => {
  const prisma: any = {
    roomType: {
      findMany: jest.fn(),
    },
    room: {
      count: jest.fn(),
    },
    roomBlock: {
      findMany: jest.fn(),
    },
    reservationRoom: {
      count: jest.fn(),
    },
  };

  const service = new AvailabilityService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getAvailability', () => {
    it('calculates availability for a single date', async () => {
      prisma.roomType.findMany.mockResolvedValue([
        {
          id: 'rt-1',
          code: 'DLX',
          name: 'Deluxe',
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
        },
      ]);
      prisma.room.count.mockResolvedValue(10); // 10 physical rooms
      prisma.roomBlock.findMany.mockResolvedValue([{ roomId: 'r-1' }]); // 1 blocked
      prisma.reservationRoom.count.mockResolvedValue(3); // 3 occupied

      const result = await service.getAvailability({
        propertyId: 'prop-1',
        startDate: '2026-03-20',
        endDate: '2026-03-20',
      });

      expect(result).toHaveLength(1);
      expect(result[0].totalPhysical).toBe(10);
      expect(result[0].blocked).toBe(1);
      expect(result[0].occupied).toBe(3);
      expect(result[0].available).toBe(6); // 10 - 1 - 3
    });

    it('calculates availability across multiple dates', async () => {
      prisma.roomType.findMany.mockResolvedValue([
        {
          id: 'rt-1',
          code: 'DLX',
          name: 'Deluxe',
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
        },
      ]);
      prisma.room.count.mockResolvedValue(5);
      prisma.roomBlock.findMany.mockResolvedValue([]);
      prisma.reservationRoom.count.mockResolvedValue(2);

      const result = await service.getAvailability({
        propertyId: 'prop-1',
        startDate: '2026-03-20',
        endDate: '2026-03-22',
      });

      // 3 dates x 1 room type = 3 entries
      expect(result).toHaveLength(3);
      expect(result[0].available).toBe(3); // 5 - 0 - 2
      expect(result[1].available).toBe(3);
      expect(result[2].available).toBe(3);
    });

    it('filters room types by occupancy', async () => {
      prisma.roomType.findMany.mockResolvedValue([
        {
          id: 'rt-1',
          code: 'STD',
          name: 'Standard',
          maxAdults: 1,
          maxChildren: 0,
          maxOccupancy: 1,
        },
        {
          id: 'rt-2',
          code: 'DLX',
          name: 'Deluxe',
          maxAdults: 3,
          maxChildren: 2,
          maxOccupancy: 4,
        },
      ]);
      prisma.room.count.mockResolvedValue(5);
      prisma.roomBlock.findMany.mockResolvedValue([]);
      prisma.reservationRoom.count.mockResolvedValue(0);

      const result = await service.getAvailability({
        propertyId: 'prop-1',
        startDate: '2026-03-20',
        endDate: '2026-03-20',
        adults: 2,
      });

      // Only DLX should match (maxAdults >= 2)
      expect(result).toHaveLength(1);
      expect(result[0].roomTypeCode).toBe('DLX');
    });

    it('returns zero availability when fully booked', async () => {
      prisma.roomType.findMany.mockResolvedValue([
        {
          id: 'rt-1',
          code: 'DLX',
          name: 'Deluxe',
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
        },
      ]);
      prisma.room.count.mockResolvedValue(3);
      prisma.roomBlock.findMany.mockResolvedValue([]);
      prisma.reservationRoom.count.mockResolvedValue(5); // more occupied than rooms

      const result = await service.getAvailability({
        propertyId: 'prop-1',
        startDate: '2026-03-20',
        endDate: '2026-03-20',
      });

      expect(result[0].available).toBe(0); // Math.max(0, ...)
    });

    it('rejects invalid date range', async () => {
      await expect(
        service.getAvailability({
          propertyId: 'prop-1',
          startDate: '2026-03-25',
          endDate: '2026-03-20',
        }),
      ).rejects.toThrow();
    });
  });

  describe('checkAvailability', () => {
    it('returns true when sufficient rooms available', async () => {
      prisma.roomType.findMany.mockResolvedValue([
        {
          id: 'rt-1',
          code: 'DLX',
          name: 'Deluxe',
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
        },
      ]);
      prisma.room.count.mockResolvedValue(5);
      prisma.roomBlock.findMany.mockResolvedValue([]);
      prisma.reservationRoom.count.mockResolvedValue(2);

      const result = await service.checkAvailability({
        propertyId: 'prop-1',
        roomTypeId: 'rt-1',
        startDate: '2026-03-20',
        endDate: '2026-03-22',
        roomsNeeded: 2,
      });

      expect(result.available).toBe(true);
      expect(result.minAvailable).toBe(3);
    });

    it('returns false when insufficient rooms', async () => {
      prisma.roomType.findMany.mockResolvedValue([
        {
          id: 'rt-1',
          code: 'DLX',
          name: 'Deluxe',
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
        },
      ]);
      prisma.room.count.mockResolvedValue(3);
      prisma.roomBlock.findMany.mockResolvedValue([]);
      prisma.reservationRoom.count.mockResolvedValue(3);

      const result = await service.checkAvailability({
        propertyId: 'prop-1',
        roomTypeId: 'rt-1',
        startDate: '2026-03-20',
        endDate: '2026-03-22',
        roomsNeeded: 1,
      });

      expect(result.available).toBe(false);
      expect(result.minAvailable).toBe(0);
    });
  });
});
