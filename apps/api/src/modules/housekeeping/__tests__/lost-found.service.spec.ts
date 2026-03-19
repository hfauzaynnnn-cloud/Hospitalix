import { LostFoundService } from '../lost-found.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

const PROP = 'prop-1';
const USER = 'user-1';
const ITEM = 'item-1';

function buildPrisma() {
  return {
    lostFoundItem: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
  } as any;
}

function buildAudit() {
  return { recordEvent: jest.fn() } as any;
}

function makeService(prisma?: any, audit?: any) {
  return new LostFoundService(prisma ?? buildPrisma(), audit ?? buildAudit());
}

// ═══════════════════════════════════════════════════════════
// 1. CREATE ITEM
// ═══════════════════════════════════════════════════════════
describe('LostFoundService — createItem', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: LostFoundService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('creates a lost-found item', async () => {
    prisma.lostFoundItem.create.mockResolvedValue({
      id: ITEM, propertyId: PROP, description: 'Blue wallet', status: 'found',
    });

    const result = await svc.createItem({
      dto: { description: 'Blue wallet', dateFound: '2026-03-19', roomId: 'room-1' },
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(result.id).toBe(ITEM);
    expect(result.status).toBe('found');
    expect(prisma.lostFoundItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          propertyId: PROP,
          description: 'Blue wallet',
          status: 'found',
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'LOST_FOUND_ITEM_CREATED' }),
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 2. UPDATE ITEM
// ═══════════════════════════════════════════════════════════
describe('LostFoundService — updateItem', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: LostFoundService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('updates description and storage location', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({
      id: ITEM, propertyId: PROP, status: 'found',
    });
    prisma.lostFoundItem.update.mockResolvedValue({
      id: ITEM, description: 'Red wallet', storageLocation: 'Drawer B',
    });

    const result = await svc.updateItem({
      itemId: ITEM,
      dto: { description: 'Red wallet', storageLocation: 'Drawer B' },
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(result.description).toBe('Red wallet');
  });

  it('rejects updating a claimed item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({
      id: ITEM, propertyId: PROP, status: 'claimed',
    });

    await expect(
      svc.updateItem({
        itemId: ITEM,
        dto: { description: 'x' },
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects updating a disposed item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({
      id: ITEM, propertyId: PROP, status: 'disposed',
    });

    await expect(
      svc.updateItem({
        itemId: ITEM,
        dto: { description: 'x' },
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException for missing item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue(null);

    await expect(
      svc.updateItem({ itemId: 'bad', dto: {}, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. CLAIM ITEM
// ═══════════════════════════════════════════════════════════
describe('LostFoundService — claimItem', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: LostFoundService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('claims a found item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({
      id: ITEM, propertyId: PROP, status: 'found',
    });
    prisma.lostFoundItem.update.mockResolvedValue({
      id: ITEM, status: 'claimed', claimedByName: 'John Doe',
    });

    const result = await svc.claimItem({
      itemId: ITEM,
      propertyId: PROP,
      actorUserId: USER,
      claimedByName: 'John Doe',
      claimNotes: 'Guest from room 101',
    });

    expect(result.status).toBe('claimed');
    expect(result.claimedByName).toBe('John Doe');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'LOST_FOUND_ITEM_CLAIMED' }),
    );
  });

  it('rejects claiming an already-claimed item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({
      id: ITEM, propertyId: PROP, status: 'claimed',
    });

    await expect(
      svc.claimItem({ itemId: ITEM, propertyId: PROP, actorUserId: USER, claimedByName: 'x' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects claiming a disposed item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({
      id: ITEM, propertyId: PROP, status: 'disposed',
    });

    await expect(
      svc.claimItem({ itemId: ITEM, propertyId: PROP, actorUserId: USER, claimedByName: 'x' }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. LIST & GET ITEMS
// ═══════════════════════════════════════════════════════════
describe('LostFoundService — listItems / getItem', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: LostFoundService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('lists items with no filters', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([]);
    await svc.listItems({ propertyId: PROP });
    expect(prisma.lostFoundItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { propertyId: PROP } }),
    );
  });

  it('applies roomId and status filters', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([]);
    await svc.listItems({ propertyId: PROP, roomId: 'room-1', status: 'found' });
    expect(prisma.lostFoundItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ roomId: 'room-1', status: 'found' }),
      }),
    );
  });

  it('gets a single item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue({ id: ITEM, propertyId: PROP });
    const result = await svc.getItem(ITEM, PROP);
    expect(result.id).toBe(ITEM);
  });

  it('throws NotFoundException for missing item', async () => {
    prisma.lostFoundItem.findFirst.mockResolvedValue(null);
    await expect(svc.getItem('bad', PROP)).rejects.toThrow(NotFoundException);
  });
});
