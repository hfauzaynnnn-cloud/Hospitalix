import { InventoryEngineService } from '../inventory-engine.service';

// ── Mock helpers ─────────────────────────────────────────

const PROP = 'prop-1';
const RT_ID = 'rt-deluxe';

function buildPrisma(overrides: any = {}) {
  return {
    roomType: {
      findMany: jest.fn().mockResolvedValue([
        { id: RT_ID, code: 'DLX', name: 'Deluxe', sortOrder: 0 },
      ]),
      ...(overrides.roomType ?? {}),
    },
    room: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'room-1', isActive: true, number: '101', status: 'clean', features: [], roomTypeId: RT_ID },
        { id: 'room-2', isActive: true, number: '102', status: 'clean', features: [], roomTypeId: RT_ID },
        { id: 'room-3', isActive: true, number: '103', status: 'dirty', features: ['sea_view'], roomTypeId: RT_ID },
        { id: 'room-4', isActive: true, number: '104', status: 'inspected', features: ['connecting'], roomTypeId: RT_ID },
        { id: 'room-5', isActive: false, number: '105', status: 'clean', features: [], roomTypeId: RT_ID },
      ]),
      count: jest.fn().mockResolvedValue(0),
      ...(overrides.room ?? {}),
    },
    roomBlock: {
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.roomBlock ?? {}),
    },
    reservationRoom: {
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn().mockResolvedValue(null),
      ...(overrides.reservationRoom ?? {}),
    },
    inventoryBlock: {
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.inventoryBlock ?? {}),
    },
    inventoryStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
      ...(overrides.inventoryStrategy ?? {}),
    },
    roomAssignment: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      ...(overrides.roomAssignment ?? {}),
    },
  } as any;
}

function makeEngine(overrides: any = {}) {
  const prisma = buildPrisma(overrides);
  const engine = new InventoryEngineService(prisma);
  return { engine, prisma };
}

// ═══════════════════════════════════════════════════════════
// 1. BASIC INVENTORY RESOLUTION
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — basic resolution', () => {
  it('resolves daily inventory with no blocks or reservations', async () => {
    const { engine } = makeEngine();

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result).toHaveLength(1);
    const day = result[0];
    expect(day.totalPhysical).toBe(4); // 5 rooms, 1 inactive
    expect(day.inactive).toBe(1);
    expect(day.oooRooms).toBe(0);
    expect(day.oosRooms).toBe(0);
    expect(day.roomBlocked).toBe(0);
    expect(day.inventoryBlocked).toBe(0);
    expect(day.reserved).toBe(0);
    expect(day.sellable).toBe(4);
    expect(day.remaining).toBe(4);
    expect(day.overbookedBy).toBe(0);
  });

  it('resolves across multiple dates', async () => {
    const { engine } = makeEngine();

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-12',
    });

    expect(result).toHaveLength(3);
    expect(result.map((r) => r.date)).toEqual(['2026-07-10', '2026-07-11', '2026-07-12']);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. OOO / OOS BLOCKS
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — OOO/OOS handling', () => {
  it('reduces sellable by OOO rooms', async () => {
    const { engine } = makeEngine({
      roomBlock: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.blockType === 'out_of_order') {
            return Promise.resolve([{ roomId: 'room-1' }]);
          }
          return Promise.resolve([]);
        }),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].oooRooms).toBe(1);
    expect(result[0].sellable).toBe(3);
    expect(result[0].reasons).toContain('1 rooms OOO');
  });

  it('reduces sellable by OOS rooms', async () => {
    const { engine } = makeEngine({
      roomBlock: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.blockType === 'out_of_service') {
            return Promise.resolve([{ roomId: 'room-2' }]);
          }
          return Promise.resolve([]);
        }),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].oosRooms).toBe(1);
    expect(result[0].sellable).toBe(3);
    expect(result[0].reasons).toContain('1 rooms OOS');
  });

  it('reduces sellable by both OOO and OOS', async () => {
    const { engine } = makeEngine({
      roomBlock: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.blockType === 'out_of_order') {
            return Promise.resolve([{ roomId: 'room-1' }]);
          }
          if (where?.blockType === 'out_of_service') {
            return Promise.resolve([{ roomId: 'room-2' }]);
          }
          return Promise.resolve([]);
        }),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].oooRooms).toBe(1);
    expect(result[0].oosRooms).toBe(1);
    expect(result[0].totalBlocked).toBe(2);
    expect(result[0].sellable).toBe(2);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. ROOM-LEVEL BLOCKS (maintenance, owner, event)
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — room blocks', () => {
  it('reduces sellable by maintenance-blocked rooms', async () => {
    const { engine } = makeEngine({
      roomBlock: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.blockType && where.blockType.notIn) {
            // "other" blocks query
            return Promise.resolve([{ roomId: 'room-3' }]);
          }
          return Promise.resolve([]);
        }),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].roomBlocked).toBe(1);
    expect(result[0].sellable).toBe(3);
    expect(result[0].reasons).toContain('1 rooms blocked');
  });
});

// ═══════════════════════════════════════════════════════════
// 4. INVENTORY-LEVEL BLOCKS
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — inventory blocks', () => {
  it('reduces sellable by allotment reduction', async () => {
    const { engine } = makeEngine({
      inventoryBlock: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ib-1', blockType: 'allotment_reduction', name: 'Group Hold', quantity: 2 },
        ]),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].inventoryBlocked).toBe(2);
    expect(result[0].sellable).toBe(2);
    expect(result[0].reasons).toContain('Block: Group Hold (2)');
  });

  it('stop-sell blocks all inventory', async () => {
    const { engine } = makeEngine({
      inventoryBlock: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ib-2', blockType: 'stop_sell', name: 'Holiday Closure', quantity: 0 },
        ]),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].sellable).toBe(0);
    expect(result[0].reasons).toContain('Stop-sell: Holiday Closure');
  });
});

// ═══════════════════════════════════════════════════════════
// 5. RESERVATION CONSUMPTION
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — reservation consumption', () => {
  it('reduces remaining by confirmed/checked_in reservations', async () => {
    const { engine } = makeEngine({
      reservationRoom: {
        count: jest.fn().mockResolvedValue(2),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].reserved).toBe(2);
    expect(result[0].remaining).toBe(2); // 4 sellable - 2 reserved
  });

  it('tracks occupied separately from reserved', async () => {
    const { engine } = makeEngine({
      reservationRoom: {
        count: jest.fn()
          .mockResolvedValueOnce(3) // reserved (confirmed + checked_in)
          .mockResolvedValueOnce(1), // occupied (checked_in only)
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].reserved).toBe(3);
    expect(result[0].occupied).toBe(1);
  });
});

// ═══════════════════════════════════════════════════════════
// 6. OVERBOOKING
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — overbooking', () => {
  it('detects overbooking when reserved > physical - blocked', async () => {
    const { engine } = makeEngine({
      reservationRoom: {
        count: jest.fn().mockResolvedValue(5),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].overbookedBy).toBe(1); // 5 reserved - 4 physical
    expect(result[0].remaining).toBe(-1);
    expect(result[0].withinOverbookingPolicy).toBe(false); // no overbooking allowed by default
  });

  it('fixed buffer allows overbooking within capacity', async () => {
    const { engine } = makeEngine({
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          overbookingMode: 'fixed_buffer',
          overbookingBuffer: 2,
          overbookingBufferPct: 0,
          tentativeConsumesInventory: false,
          holdConsumesInventory: false,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          allowRoomMovesAfterCheckin: true,
          housekeepingEnforcement: true,
        }),
      },
      reservationRoom: {
        count: jest.fn().mockResolvedValue(5),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].overbookingCapacity).toBe(2);
    expect(result[0].sellable).toBe(6); // 4 + 2 buffer
    expect(result[0].remaining).toBe(1); // 6 - 5
    expect(result[0].overbookedBy).toBe(1); // 5 - 4 physical
    expect(result[0].withinOverbookingPolicy).toBe(true); // 1 <= 2
  });

  it('percentage buffer calculates capacity correctly', async () => {
    const { engine } = makeEngine({
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          overbookingMode: 'percentage_buffer',
          overbookingBuffer: 0,
          overbookingBufferPct: 25,
          tentativeConsumesInventory: false,
          holdConsumesInventory: false,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          allowRoomMovesAfterCheckin: true,
          housekeepingEnforcement: true,
        }),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    // 25% of 4 physical = 1
    expect(result[0].overbookingCapacity).toBe(1);
    expect(result[0].sellable).toBe(5);
  });

  it('overbooking exceeding policy flagged correctly', async () => {
    const { engine } = makeEngine({
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          overbookingMode: 'fixed_buffer',
          overbookingBuffer: 1,
          overbookingBufferPct: 0,
          tentativeConsumesInventory: false,
          holdConsumesInventory: false,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          allowRoomMovesAfterCheckin: true,
          housekeepingEnforcement: true,
        }),
      },
      reservationRoom: {
        count: jest.fn().mockResolvedValue(6),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].overbookedBy).toBe(2); // 6 - 4
    expect(result[0].withinOverbookingPolicy).toBe(false); // 2 > 1
  });
});

// ═══════════════════════════════════════════════════════════
// 7. STRATEGY FLAGS
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — strategy flags', () => {
  it('tentative reservations consume inventory when enabled', async () => {
    // When tentativeConsumesInventory is true, the consumingStatuses
    // includes 'tentative'. We verify by checking the call args.
    const { engine, prisma } = makeEngine({
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          overbookingMode: 'none',
          overbookingBuffer: 0,
          overbookingBufferPct: 0,
          tentativeConsumesInventory: true,
          holdConsumesInventory: false,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          allowRoomMovesAfterCheckin: true,
          housekeepingEnforcement: true,
        }),
      },
      reservationRoom: {
        count: jest.fn().mockResolvedValue(3),
      },
    });

    await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    // Check that the reservation room count query included 'tentative'
    const calls = prisma.reservationRoom.count.mock.calls;
    const firstCall = calls[0][0];
    expect(firstCall.where.reservation.status.in).toContain('tentative');
  });

  it('hold/new reservations consume inventory when enabled', async () => {
    const { engine, prisma } = makeEngine({
      inventoryStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          overbookingMode: 'none',
          overbookingBuffer: 0,
          overbookingBufferPct: 0,
          tentativeConsumesInventory: false,
          holdConsumesInventory: true,
          roomAssignmentRequiredAtCheckin: true,
          autoAssignOnCheckin: false,
          allowPreAssignment: true,
          allowRoomMovesAfterCheckin: true,
          housekeepingEnforcement: true,
        }),
      },
      reservationRoom: {
        count: jest.fn().mockResolvedValue(1),
      },
    });

    await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    const calls = prisma.reservationRoom.count.mock.calls;
    expect(calls[0][0].where.reservation.status.in).toContain('new');
  });
});

// ═══════════════════════════════════════════════════════════
// 8. CANDIDATE ROOMS
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — candidate rooms', () => {
  it('returns eligible and ineligible rooms', async () => {
    const { engine } = makeEngine({
      room: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'room-1', number: '101', status: 'clean', features: [], roomTypeId: RT_ID, isActive: true },
          { id: 'room-2', number: '102', status: 'out_of_order', features: [], roomTypeId: RT_ID, isActive: true },
        ]),
      },
    });

    const candidates = await engine.getCandidateRooms({
      propertyId: PROP,
      roomTypeId: RT_ID,
      arrivalDate: '2026-07-10',
      departureDate: '2026-07-12',
    });

    expect(candidates).toHaveLength(2);
    expect(candidates[0].eligible).toBe(true);
    expect(candidates[1].eligible).toBe(false);
    expect(candidates[1].reasons).toContain('Room status: out_of_order');
  });

  it('scores rooms by feature preference', async () => {
    const { engine } = makeEngine({
      room: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'room-1', number: '101', status: 'clean', features: [], roomTypeId: RT_ID, isActive: true },
          { id: 'room-3', number: '103', status: 'clean', features: ['sea_view', 'connecting'], roomTypeId: RT_ID, isActive: true },
        ]),
      },
    });

    const candidates = await engine.getCandidateRooms({
      propertyId: PROP,
      roomTypeId: RT_ID,
      arrivalDate: '2026-07-10',
      departureDate: '2026-07-12',
      preferredFeatures: ['sea_view'],
    });

    expect(candidates[1].featureScore).toBe(1);
    expect(candidates[0].featureScore).toBe(0);
  });

  it('marks rooms with active blocks as ineligible', async () => {
    const { engine } = makeEngine({
      room: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'room-1', number: '101', status: 'clean', features: [], roomTypeId: RT_ID, isActive: true },
        ]),
      },
      roomBlock: {
        findMany: jest.fn().mockResolvedValue([
          { blockType: 'maintenance' },
        ]),
      },
    });

    const candidates = await engine.getCandidateRooms({
      propertyId: PROP,
      roomTypeId: RT_ID,
      arrivalDate: '2026-07-10',
      departureDate: '2026-07-12',
    });

    expect(candidates[0].eligible).toBe(false);
    expect(candidates[0].reasons[0]).toContain('Blocked');
  });
});

// ═══════════════════════════════════════════════════════════
// 9. COMBINED SCENARIO
// ═══════════════════════════════════════════════════════════
describe('InventoryEngine — combined scenarios', () => {
  it('OOO + reservation + inventory block compound correctly', async () => {
    const { engine } = makeEngine({
      roomBlock: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.blockType === 'out_of_order') {
            return Promise.resolve([{ roomId: 'room-1' }]);
          }
          if (where?.blockType === 'out_of_service') {
            return Promise.resolve([]);
          }
          if (where?.blockType?.notIn) {
            return Promise.resolve([{ roomId: 'room-2' }]); // maintenance
          }
          return Promise.resolve([]);
        }),
      },
      inventoryBlock: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ib-1', blockType: 'allotment_reduction', name: 'Event', quantity: 1 },
        ]),
      },
      reservationRoom: {
        count: jest.fn().mockResolvedValue(1),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    const day = result[0];
    // total: 4, OOO: 1, maintenance: 1, inv block: 1 = 3 blocked
    expect(day.totalBlocked).toBe(3);
    expect(day.sellable).toBe(1); // 4 - 3
    expect(day.reserved).toBe(1);
    expect(day.remaining).toBe(0);
    expect(day.overbookedBy).toBe(0);
  });

  it('all rooms blocked = 0 sellable', async () => {
    const { engine } = makeEngine({
      roomBlock: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.blockType === 'out_of_order') {
            return Promise.resolve([
              { roomId: 'room-1' }, { roomId: 'room-2' },
              { roomId: 'room-3' }, { roomId: 'room-4' },
            ]);
          }
          return Promise.resolve([]);
        }),
      },
    });

    const result = await engine.resolveInventory({
      propertyId: PROP,
      startDate: '2026-07-10',
      endDate: '2026-07-10',
    });

    expect(result[0].sellable).toBe(0);
    expect(result[0].remaining).toBe(0);
  });
});
