import { RoomAllocationService } from '../room-allocation.service';
import { InventoryEngineService } from '../inventory-engine.service';

// ── Mock helpers ─────────────────────────────────────────

const PROP = 'prop-1';

function buildAudit() {
  return { recordEvent: jest.fn().mockResolvedValue(undefined) };
}

function buildPrisma(overrides: any = {}) {
  return {
    reservationRoom: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      ...(overrides.reservationRoom ?? {}),
    },
    room: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.room ?? {}),
    },
    roomBlock: {
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.roomBlock ?? {}),
    },
    roomAssignment: {
      create: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'asgn-new', ...data }),
      ),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      ...(overrides.roomAssignment ?? {}),
    },
    roomMove: {
      create: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'move-new', ...data }),
      ),
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.roomMove ?? {}),
    },
    roomType: {
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.roomType ?? {}),
    },
    inventoryStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
      ...(overrides.inventoryStrategy ?? {}),
    },
    inventoryBlock: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  } as any;
}

function makeResRoom(overrides: any = {}) {
  return {
    id: 'rr-1',
    roomTypeId: 'rt-1',
    roomId: null,
    reservation: {
      id: 'res-1',
      propertyId: PROP,
      status: 'confirmed',
      arrivalDate: new Date('2026-07-10'),
      departureDate: new Date('2026-07-13'),
    },
    ...overrides,
  };
}

function makeRoom(overrides: any = {}) {
  return {
    id: 'room-101',
    propertyId: PROP,
    roomTypeId: 'rt-1',
    number: '101',
    status: 'clean',
    isActive: true,
    features: [],
    ...overrides,
  };
}

function buildService(prismaOverrides: any = {}) {
  const prisma = buildPrisma(prismaOverrides);
  const audit = buildAudit();
  const inventoryEngine = new InventoryEngineService(prisma);
  const service = new RoomAllocationService(prisma, audit as any, inventoryEngine);
  return { service, prisma, audit };
}

// ═══════════════════════════════════════════════════════════
// 1. MANUAL ASSIGNMENT
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — manual assignment', () => {
  it('assigns a room to a reservation room', async () => {
    const { service, prisma, audit } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn().mockResolvedValue({}),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom()),
        findMany: jest.fn().mockResolvedValue([]),
      },
    });

    const result = await service.assignRoom({
      reservationRoomId: 'rr-1',
      roomId: 'room-101',
      propertyId: PROP,
      actorUserId: 'user-1',
    });

    expect(result.roomId).toBe('room-101');
    expect(result.status).toBe('assigned');
    expect(prisma.reservationRoom.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'rr-1' },
        data: { roomId: 'room-101' },
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalled();
  });

  it('rejects assignment when room type does not match', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom({ roomTypeId: 'rt-1' })),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ roomTypeId: 'rt-DIFFERENT' })),
      },
    });

    await expect(
      service.assignRoom({
        reservationRoomId: 'rr-1',
        roomId: 'room-101',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('Room type mismatch');
  });

  it('rejects assignment when room is inactive', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ isActive: false })),
      },
    });

    await expect(
      service.assignRoom({
        reservationRoomId: 'rr-1',
        roomId: 'room-101',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('inactive');
  });

  it('rejects assignment when room has active OOO block', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom()),
        findMany: jest.fn().mockResolvedValue([]),
      },
      roomBlock: {
        findMany: jest.fn().mockResolvedValue([
          { blockType: 'out_of_order', startDate: new Date('2026-07-11'), endDate: new Date('2026-07-12') },
        ]),
      },
    });

    await expect(
      service.assignRoom({
        reservationRoomId: 'rr-1',
        roomId: 'room-101',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('active blocks');
  });

  it('rejects assignment when room has overlapping assignment', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom()),
        findMany: jest.fn().mockResolvedValue([]),
      },
      roomAssignment: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          // Overlap check query returns an existing assignment
          if (where?.roomId === 'room-101' && where?.isCurrentAssignment === true) {
            return Promise.resolve([{ reservationRoomId: 'rr-OTHER' }]);
          }
          return Promise.resolve([]);
        }),
        create: jest.fn(),
        update: jest.fn(),
      },
      // The overlapping reservation room
    });

    // Mock the nested reservationRoom lookup for overlap check
    const prisma = (service as any).prisma;
    prisma.reservationRoom.findUnique = jest.fn().mockImplementation(({ where }: any) => {
      if (where?.id === 'rr-OTHER') {
        return Promise.resolve({
          reservation: {
            arrivalDate: new Date('2026-07-11'),
            departureDate: new Date('2026-07-14'),
          },
        });
      }
      return Promise.resolve(makeResRoom());
    });

    await expect(
      service.assignRoom({
        reservationRoomId: 'rr-1',
        roomId: 'room-101',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('already assigned');
  });

  it('sets checked_in_room status when reservation is checked_in', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(
          makeResRoom({
            reservation: {
              id: 'res-1',
              propertyId: PROP,
              status: 'checked_in',
              arrivalDate: new Date('2026-07-10'),
              departureDate: new Date('2026-07-13'),
            },
          }),
        ),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom()),
        findMany: jest.fn().mockResolvedValue([]),
      },
    });

    const result = await service.assignRoom({
      reservationRoomId: 'rr-1',
      roomId: 'room-101',
      propertyId: PROP,
      actorUserId: 'user-1',
    });

    expect(result.status).toBe('checked_in_room');
  });
});

// ═══════════════════════════════════════════════════════════
// 2. AUTO ASSIGNMENT
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — auto assignment', () => {
  it('selects best clean room automatically', async () => {
    const resRoom = makeResRoom();
    const rooms = [
      makeRoom({ id: 'room-dirty', number: '201', status: 'dirty' }),
      makeRoom({ id: 'room-clean', number: '202', status: 'clean' }),
      makeRoom({ id: 'room-inspected', number: '203', status: 'inspected' }),
    ];

    const { service, prisma } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(resRoom),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockImplementation(({ where }: any) => {
          const r = rooms.find((r) => r.id === where?.id);
          return Promise.resolve(r ?? null);
        }),
        findMany: jest.fn().mockResolvedValue(rooms),
      },
    });

    const result = await service.autoAssignRoom({
      reservationRoomId: 'rr-1',
      propertyId: PROP,
      actorUserId: 'user-1',
    });

    // Should prefer inspected over clean
    expect(result.roomId).toBe('room-inspected');
  });

  it('throws when no eligible rooms available', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([
          makeRoom({ id: 'room-ooo', status: 'out_of_order' }),
        ]),
      },
    });

    await expect(
      service.autoAssignRoom({
        reservationRoomId: 'rr-1',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('No eligible rooms');
  });
});

// ═══════════════════════════════════════════════════════════
// 3. UNASSIGNMENT
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — unassignment', () => {
  it('releases current assignment and clears roomId', async () => {
    const { service, prisma, audit } = buildService({
      roomAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'asgn-1',
          roomId: 'room-101',
          status: 'assigned',
          isCurrentAssignment: true,
          reservationRoomId: 'rr-1',
        }),
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      reservationRoom: {
        update: jest.fn().mockResolvedValue({}),
      },
    });

    const result = await service.unassignRoom({
      reservationRoomId: 'rr-1',
      propertyId: PROP,
      actorUserId: 'user-1',
      reason: 'guest request',
    });

    expect(result.unassigned).toBe(true);
    expect(result.previousRoomId).toBe('room-101');
    expect(prisma.reservationRoom.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { roomId: null } }),
    );
  });

  it('throws when no current assignment exists', async () => {
    const { service } = buildService();

    await expect(
      service.unassignRoom({
        reservationRoomId: 'rr-1',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('No current room assignment');
  });
});

// ═══════════════════════════════════════════════════════════
// 4. ROOM MOVE
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — room move', () => {
  it('moves room and creates move record', async () => {
    const { service, prisma, audit } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn().mockResolvedValue({}),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ id: 'room-202', number: '202' })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      roomAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'asgn-old',
          roomId: 'room-101',
          status: 'assigned',
          isCurrentAssignment: true,
          reservationRoomId: 'rr-1',
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'asgn-new', ...data }),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
    });

    const result = await service.moveRoom({
      reservationRoomId: 'rr-1',
      toRoomId: 'room-202',
      propertyId: PROP,
      actorUserId: 'user-1',
      reason: 'Maintenance emergency',
    });

    expect(result.move.fromRoomId).toBe('room-101');
    expect(result.move.toRoomId).toBe('room-202');
    expect(result.move.reason).toBe('Maintenance emergency');
    expect(result.newAssignment.roomId).toBe('room-202');
    expect(audit.recordEvent).toHaveBeenCalled();
  });

  it('rejects move to same room', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn(),
      },
      roomAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'asgn-old',
          roomId: 'room-101',
          status: 'assigned',
          isCurrentAssignment: true,
        }),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        create: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ id: 'room-101' })),
      },
    });

    await expect(
      service.moveRoom({
        reservationRoomId: 'rr-1',
        toRoomId: 'room-101',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('same room');
  });

  it('rejects move after check-in when policy disallows', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(
          makeResRoom({
            reservation: {
              id: 'res-1',
              propertyId: PROP,
              status: 'checked_in',
              arrivalDate: new Date('2026-07-10'),
              departureDate: new Date('2026-07-13'),
            },
          }),
        ),
        update: jest.fn(),
      },
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          allowRoomMovesAfterCheckin: false,
          overbookingMode: 'none',
          overbookingBuffer: 0,
          overbookingBufferPct: 0,
          tentativeConsumesInventory: false,
          holdConsumesInventory: false,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          housekeepingEnforcement: true,
        }),
      },
    });

    await expect(
      service.moveRoom({
        reservationRoomId: 'rr-1',
        toRoomId: 'room-202',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('not allowed');
  });

  it('flags rate impact when room type changes (upgrade/downgrade)', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom({ roomTypeId: 'rt-standard' })),
        update: jest.fn().mockResolvedValue({}),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ id: 'room-suite', roomTypeId: 'rt-suite' })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      roomAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'asgn-old',
          roomId: 'room-101',
          status: 'assigned',
          isCurrentAssignment: true,
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'asgn-new', ...data }),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
    });

    const result = await service.moveRoom({
      reservationRoomId: 'rr-1',
      toRoomId: 'room-suite',
      propertyId: PROP,
      actorUserId: 'user-1',
      reason: 'Upgrade',
    });

    expect(result.move.rateImpactReview).toBe(true);
  });

  it('records wasCheckedIn flag on move', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(
          makeResRoom({
            reservation: {
              id: 'res-1',
              propertyId: PROP,
              status: 'checked_in',
              arrivalDate: new Date('2026-07-10'),
              departureDate: new Date('2026-07-13'),
            },
          }),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ id: 'room-202', number: '202' })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      roomAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'asgn-old',
          roomId: 'room-101',
          status: 'checked_in_room',
          isCurrentAssignment: true,
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'asgn-new', ...data }),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
    });

    const result = await service.moveRoom({
      reservationRoomId: 'rr-1',
      toRoomId: 'room-202',
      propertyId: PROP,
      actorUserId: 'user-1',
      reason: 'Plumbing issue',
    });

    expect(result.move.wasCheckedIn).toBe(true);
    expect(result.newAssignment.status).toBe('checked_in_room');
  });
});

// ═══════════════════════════════════════════════════════════
// 5. RELEASE ON CHECKOUT / CANCEL / NO-SHOW
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — release', () => {
  it('releases all assignments for a reservation', async () => {
    const { service, prisma } = buildService({
      reservationRoom: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'rr-1' },
          { id: 'rr-2' },
        ]),
      },
      roomAssignment: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'asgn-1', roomId: 'room-1', status: 'assigned', isCurrentAssignment: true })
          .mockResolvedValueOnce({ id: 'asgn-2', roomId: 'room-2', status: 'checked_in_room', isCurrentAssignment: true }),
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    });

    const result = await service.releaseForReservation({
      reservationId: 'res-1',
      propertyId: PROP,
      reason: 'checkout',
    });

    expect(result.releasedCount).toBe(2);
  });

  it('handles release when no assignments exist', async () => {
    const { service } = buildService({
      reservationRoom: {
        findMany: jest.fn().mockResolvedValue([{ id: 'rr-1' }]),
      },
    });

    const result = await service.releaseForReservation({
      reservationId: 'res-1',
      propertyId: PROP,
      reason: 'cancelled',
    });

    expect(result.releasedCount).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 6. MOVE & ASSIGNMENT HISTORY
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — history', () => {
  it('returns move history for a reservation room', async () => {
    const { service } = buildService({
      roomMove: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'move-1', fromRoomId: 'room-1', toRoomId: 'room-2' },
          { id: 'move-2', fromRoomId: 'room-2', toRoomId: 'room-3' },
        ]),
        create: jest.fn(),
      },
    });

    const history = await service.getMoveHistory('rr-1');
    expect(history).toHaveLength(2);
  });

  it('returns assignment history for a reservation room', async () => {
    const { service } = buildService({
      roomAssignment: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'asgn-1', roomId: 'room-1', status: 'released' },
          { id: 'asgn-2', roomId: 'room-2', status: 'assigned' },
        ]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
    });

    const history = await service.getAssignmentHistory('rr-1');
    expect(history).toHaveLength(2);
  });
});

// ═══════════════════════════════════════════════════════════
// 7. HOUSEKEEPING ENFORCEMENT
// ═══════════════════════════════════════════════════════════
describe('RoomAllocation — housekeeping enforcement', () => {
  it('rejects assignment to OOS room when enforcement is on', async () => {
    const { service } = buildService({
      reservationRoom: {
        findUnique: jest.fn().mockResolvedValue(makeResRoom()),
        update: jest.fn(),
      },
      room: {
        findFirst: jest.fn().mockResolvedValue(makeRoom({ status: 'out_of_service' })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          housekeepingEnforcement: true,
          overbookingMode: 'none',
          overbookingBuffer: 0,
          overbookingBufferPct: 0,
          tentativeConsumesInventory: false,
          holdConsumesInventory: false,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          allowRoomMovesAfterCheckin: true,
        }),
      },
    });

    await expect(
      service.assignRoom({
        reservationRoomId: 'rr-1',
        roomId: 'room-101',
        propertyId: PROP,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('out_of_service');
  });
});
