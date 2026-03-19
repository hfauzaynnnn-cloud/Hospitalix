import { InventoryService } from '../inventory.service';

describe('InventoryService (unit)', () => {
  const prisma: any = {
    roomType: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    room: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      groupBy: jest.fn(),
    },
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new InventoryService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createRoomType', () => {
    it('creates a room type successfully', async () => {
      prisma.roomType.findUnique.mockResolvedValue(null);
      prisma.roomType.create.mockResolvedValue({
        id: 'rt-1',
        propertyId: 'prop-1',
        code: 'DLX',
        name: 'Deluxe',
        baseOccupancy: 2,
        maxOccupancy: 3,
      });

      const result = await service.createRoomType({
        dto: { code: 'DLX', name: 'Deluxe', maxOccupancy: 3 },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      });

      expect(result.code).toBe('DLX');
      expect(prisma.roomType.create).toHaveBeenCalled();
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ROOM_TYPE_CREATED' }),
      );
    });

    it('rejects duplicate room type code', async () => {
      prisma.roomType.findUnique.mockResolvedValue({ id: 'rt-existing' });

      await expect(
        service.createRoomType({
          dto: { code: 'DLX', name: 'Deluxe' },
          propertyId: 'prop-1',
          actorUserId: 'user-1',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'INV_001' }),
      });
    });
  });

  describe('createRoom', () => {
    it('creates a room successfully', async () => {
      prisma.roomType.findFirst.mockResolvedValue({ id: 'rt-1' });
      prisma.room.findUnique.mockResolvedValue(null);
      prisma.room.create.mockResolvedValue({
        id: 'room-1',
        propertyId: 'prop-1',
        roomTypeId: 'rt-1',
        number: '101',
      });

      const result = await service.createRoom({
        dto: { roomTypeId: 'rt-1', number: '101' },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      });

      expect(result.number).toBe('101');
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ROOM_CREATED' }),
      );
    });

    it('rejects duplicate room number', async () => {
      prisma.roomType.findFirst.mockResolvedValue({ id: 'rt-1' });
      prisma.room.findUnique.mockResolvedValue({ id: 'room-existing' });

      await expect(
        service.createRoom({
          dto: { roomTypeId: 'rt-1', number: '101' },
          propertyId: 'prop-1',
          actorUserId: 'user-1',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'INV_002' }),
      });
    });

    it('rejects room with unknown room type', async () => {
      prisma.roomType.findFirst.mockResolvedValue(null);

      await expect(
        service.createRoom({
          dto: { roomTypeId: 'rt-unknown', number: '999' },
          propertyId: 'prop-1',
          actorUserId: 'user-1',
        }),
      ).rejects.toThrow('Room type not found');
    });
  });

  describe('countPhysicalRoomsByType', () => {
    it('returns counts grouped by room type', async () => {
      prisma.room.groupBy.mockResolvedValue([
        { roomTypeId: 'rt-1', _count: { id: 5 } },
        { roomTypeId: 'rt-2', _count: { id: 3 } },
      ]);

      const result = await service.countPhysicalRoomsByType('prop-1');

      expect(result.get('rt-1')).toBe(5);
      expect(result.get('rt-2')).toBe(3);
    });
  });
});
