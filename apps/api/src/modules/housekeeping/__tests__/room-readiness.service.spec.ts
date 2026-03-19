import { RoomReadinessService } from '../room-readiness.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

const PROP = 'prop-1';
const ROOM = 'room-1';
const USER = 'user-1';

function buildPrisma() {
  return {
    room: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    roomBlock: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    maintenanceTicket: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    roomAssignment: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    housekeepingStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    roomStatusHistory: {
      create: jest.fn().mockResolvedValue({}),
    },
  } as any;
}

function buildAudit() {
  return { recordEvent: jest.fn() } as any;
}

function makeService(prisma?: any, audit?: any) {
  return new RoomReadinessService(prisma ?? buildPrisma(), audit ?? buildAudit());
}

// ═══════════════════════════════════════════════════════════
// 1. RESOLVE ROOM READINESS
// ═══════════════════════════════════════════════════════════
describe('RoomReadinessService — resolveRoomReadiness', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: RoomReadinessService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('resolves a clean room as clean (inspection required by default)', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'clean', number: '101' });

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.roomId).toBe(ROOM);
    // Default strategy: inspectionRequiredBeforeReady=true, so clean → 'clean' (not ready_for_checkin)
    expect(result.computedReadiness).toBe('clean');
  });

  it('resolves a clean room as ready_for_checkin when inspection NOT required', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'clean', number: '101' });
    prisma.housekeepingStrategy.findUnique.mockResolvedValue({ inspectionRequiredBeforeReady: false });

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.computedReadiness).toBe('ready_for_checkin');
  });

  it('resolves a dirty room as dirty', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'dirty', number: '101' });

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.computedReadiness).toBe('dirty');
  });

  it('resolves an inspected room as ready_for_checkin', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'inspected', number: '101' });

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.computedReadiness).toBe('ready_for_checkin');
  });

  it('resolves out_of_order room as out_of_order', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'out_of_order', number: '101' });

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.computedReadiness).toBe('out_of_order');
  });

  it('resolves out_of_service room as out_of_service', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'out_of_service', number: '101' });

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.computedReadiness).toBe('out_of_service');
  });

  it('detects maintenance_in_progress on a clean room', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'clean', number: '101' });
    prisma.maintenanceTicket.findMany.mockResolvedValue([{ id: 'mt-1', status: 'in_progress' }]);

    const result = await svc.resolveRoomReadiness(ROOM, PROP);

    expect(result.computedReadiness).toBe('maintenance_in_progress');
    expect(result.hasActiveMaintenanceTicket).toBe(true);
  });

  it('throws NotFoundException for missing room', async () => {
    prisma.room.findFirst.mockResolvedValue(null);
    await expect(svc.resolveRoomReadiness('bad', PROP)).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. CHECK-IN ELIGIBILITY
// ═══════════════════════════════════════════════════════════
describe('RoomReadinessService — isCheckinEligible', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: RoomReadinessService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('inspected room is eligible for check-in', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'inspected', number: '101' });
    const result = await svc.isCheckinEligible(ROOM, PROP);
    expect(result.eligible).toBe(true);
  });

  it('clean room is NOT eligible when inspection is required (default)', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'clean', number: '101' });
    const result = await svc.isCheckinEligible(ROOM, PROP);
    // Default: inspectionRequiredBeforeReady=true → clean stays 'clean' → not in CHECKIN_ELIGIBLE_STATES
    expect(result.eligible).toBe(false);
  });

  it('clean room IS eligible when inspection is NOT required', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'clean', number: '101' });
    prisma.housekeepingStrategy.findUnique.mockResolvedValue({ inspectionRequiredBeforeReady: false });
    const result = await svc.isCheckinEligible(ROOM, PROP);
    expect(result.eligible).toBe(true);
  });

  it('dirty room is NOT eligible for check-in', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'dirty', number: '101' });
    const result = await svc.isCheckinEligible(ROOM, PROP);
    expect(result.eligible).toBe(false);
  });

  it('out_of_order room is NOT eligible for check-in', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'out_of_order', number: '101' });
    const result = await svc.isCheckinEligible(ROOM, PROP);
    expect(result.eligible).toBe(false);
  });

  it('maintenance_in_progress room is NOT eligible for check-in', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'clean', number: '101' });
    prisma.maintenanceTicket.findMany.mockResolvedValue([{ id: 'mt-1', status: 'in_progress' }]);
    const result = await svc.isCheckinEligible(ROOM, PROP);
    expect(result.eligible).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. UPDATE ROOM STATUS
// ═══════════════════════════════════════════════════════════
describe('RoomReadinessService — updateRoomStatus', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: RoomReadinessService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  const validTransitions: [string, string][] = [
    ['dirty', 'pickup'],
    ['dirty', 'clean'],
    ['pickup', 'clean'],
    ['clean', 'inspected'],
    ['inspected', 'dirty'],
    ['dirty', 'out_of_service'],
    ['out_of_service', 'dirty'],
  ];

  it.each(validTransitions)('allows transition %s → %s', async (from, to) => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: from, number: '101' });
    prisma.room.update.mockResolvedValue({ id: ROOM, status: to });

    const result = await svc.updateRoomStatus({
      roomId: ROOM, propertyId: PROP, newStatus: to, actorUserId: USER,
    });

    expect(result.status).toBe(to);
    expect(prisma.roomStatusHistory.create).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROOM_STATUS_CHANGED' }),
    );
  });

  const invalidTransitions: [string, string][] = [
    ['clean', 'pickup'],
    ['inspected', 'pickup'],
    ['dirty', 'inspected'],
  ];

  it.each(invalidTransitions)('rejects invalid transition %s → %s', async (from, to) => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: from, number: '101' });
    await expect(
      svc.updateRoomStatus({ roomId: ROOM, propertyId: PROP, newStatus: to, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when room not found', async () => {
    prisma.room.findFirst.mockResolvedValue(null);
    await expect(
      svc.updateRoomStatus({ roomId: 'bad', propertyId: PROP, newStatus: 'clean', actorUserId: USER }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. OVERRIDE ROOM READINESS
// ═══════════════════════════════════════════════════════════
describe('RoomReadinessService — overrideRoomReadiness', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: RoomReadinessService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('overrides room status regardless of normal transition rules', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP, status: 'dirty', number: '101' });
    prisma.room.update.mockResolvedValue({ id: ROOM, status: 'inspected' });

    const result = await svc.overrideRoomReadiness({
      roomId: ROOM, propertyId: PROP, newStatus: 'inspected',
      reason: 'Manager override', actorUserId: USER,
    });

    expect(result.status).toBe('inspected');
    expect(prisma.roomStatusHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ reason: 'Manager override' }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROOM_STATUS_OVERRIDE' }),
    );
  });

  it('throws NotFoundException when room not found', async () => {
    prisma.room.findFirst.mockResolvedValue(null);
    await expect(
      svc.overrideRoomReadiness({
        roomId: 'bad', propertyId: PROP, newStatus: 'clean', reason: 'test', actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. RESOLVE ALL ROOM READINESS
// ═══════════════════════════════════════════════════════════
describe('RoomReadinessService — resolveAllRoomReadiness', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: RoomReadinessService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('returns readiness for all rooms in property', async () => {
    prisma.room.findMany.mockResolvedValue([
      { id: 'r1', propertyId: PROP, status: 'clean', number: '101' },
      { id: 'r2', propertyId: PROP, status: 'dirty', number: '102' },
    ]);
    // For each individual resolve call
    prisma.room.findFirst
      .mockResolvedValueOnce({ id: 'r1', propertyId: PROP, status: 'clean', number: '101' })
      .mockResolvedValueOnce({ id: 'r2', propertyId: PROP, status: 'dirty', number: '102' });

    const result = await svc.resolveAllRoomReadiness(PROP);

    expect(result).toHaveLength(2);
  });
});
