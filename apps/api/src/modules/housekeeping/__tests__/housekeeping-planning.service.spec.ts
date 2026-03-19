import { HousekeepingPlanningService } from '../housekeeping-planning.service';

const PROP = 'prop-1';

function buildPrisma() {
  return {
    room: {
      findMany: jest.fn(),
    },
    housekeepingTask: {
      findMany: jest.fn(),
    },
    reservation: {
      findMany: jest.fn(),
    },
    reservationRoom: {
      findMany: jest.fn(),
    },
    businessDateControl: {
      findUnique: jest.fn().mockResolvedValue({ currentBusinessDate: new Date('2026-03-19') }),
    },
    maintenanceTicket: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  } as any;
}

function buildRoomReadiness() {
  return {
    resolveRoomReadiness: jest.fn(),
    resolveAllRoomReadiness: jest.fn().mockResolvedValue([]),
  } as any;
}

function makeService(prisma?: any, roomReadiness?: any) {
  return new HousekeepingPlanningService(
    prisma ?? buildPrisma(),
    roomReadiness ?? buildRoomReadiness(),
  );
}

// ═══════════════════════════════════════════════════════════
// 1. DAILY CLASSIFICATION
// ═══════════════════════════════════════════════════════════
describe('HousekeepingPlanningService — getDailyClassification', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let roomReadiness: ReturnType<typeof buildRoomReadiness>;
  let svc: HousekeepingPlanningService;

  beforeEach(() => {
    prisma = buildPrisma();
    roomReadiness = buildRoomReadiness();
    svc = makeService(prisma, roomReadiness);
  });

  it('classifies rooms by readiness and reservation status', async () => {
    roomReadiness.resolveAllRoomReadiness.mockResolvedValue([
      { roomId: 'r1', roomNumber: '101', floor: '1', zone: null, wing: null, physicalStatus: 'dirty', computedReadiness: 'dirty', isCheckinEligible: false, isAutoAssignEligible: false, isBlockedFromSale: false, isAssignable: false, hasActiveMaintenanceTicket: false, hasActiveRoomBlock: false, isOccupied: false },
      { roomId: 'r2', roomNumber: '102', floor: '1', zone: null, wing: null, physicalStatus: 'clean', computedReadiness: 'ready_clean', isCheckinEligible: true, isAutoAssignEligible: true, isBlockedFromSale: false, isAssignable: true, hasActiveMaintenanceTicket: false, hasActiveRoomBlock: false, isOccupied: false },
      { roomId: 'r3', roomNumber: '103', floor: '1', zone: null, wing: null, physicalStatus: 'out_of_order', computedReadiness: 'out_of_order', isCheckinEligible: false, isAutoAssignEligible: false, isBlockedFromSale: true, isAssignable: false, hasActiveMaintenanceTicket: false, hasActiveRoomBlock: false, isOccupied: false },
    ]);
    prisma.reservation.findMany.mockResolvedValue([]);
    prisma.housekeepingTask.findMany.mockResolvedValue([]);

    const result = await svc.getDailyClassification({ propertyId: PROP });

    expect(result).toBeDefined();
    expect(result.classifications).toBeDefined();
    expect(result.summary).toBeDefined();
    // Total rooms across all classifications
    const totalRooms = Object.values(result.classifications).flat().length;
    expect(totalRooms).toBe(3);
  });

  it('returns empty classifications when no rooms', async () => {
    roomReadiness.resolveAllRoomReadiness.mockResolvedValue([]);
    prisma.reservation.findMany.mockResolvedValue([]);
    prisma.housekeepingTask.findMany.mockResolvedValue([]);

    const result = await svc.getDailyClassification({ propertyId: PROP });

    expect(result.classifications).toBeDefined();
    expect(Object.values(result.classifications).flat().length).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. PLANNING BOARD
// ═══════════════════════════════════════════════════════════
describe('HousekeepingPlanningService — getPlanningBoard', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: HousekeepingPlanningService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('returns planning board with rooms and tasks', async () => {
    const roomReadiness = buildRoomReadiness();
    roomReadiness.resolveAllRoomReadiness.mockResolvedValue([
      { roomId: 'r1', roomNumber: '101', floor: '1', zone: null, wing: null, physicalStatus: 'dirty', computedReadiness: 'dirty', isCheckinEligible: false, isAutoAssignEligible: false, isBlockedFromSale: false, isAssignable: false, hasActiveMaintenanceTicket: false, hasActiveRoomBlock: false, isOccupied: false },
    ]);
    const localSvc = makeService(prisma, roomReadiness);

    prisma.housekeepingTask.findMany.mockResolvedValue([
      { id: 't1', roomId: 'r1', status: 'pending', taskType: 'checkout_clean', assigneeUserId: 'staff-1' },
    ]);
    prisma.reservation.findMany.mockResolvedValue([]);

    const result = await localSvc.getPlanningBoard({ propertyId: PROP });

    expect(result).toBeDefined();
    expect(result.rooms).toBeDefined();
    expect(result.rooms.length).toBe(1);
  });

  it('applies floor filter via readiness filtering', async () => {
    const roomReadiness = buildRoomReadiness();
    roomReadiness.resolveAllRoomReadiness.mockResolvedValue([
      { roomId: 'r1', roomNumber: '201', floor: '2', zone: null, wing: null, physicalStatus: 'clean', computedReadiness: 'ready_clean', isCheckinEligible: true, isAutoAssignEligible: true, isBlockedFromSale: false, isAssignable: true, hasActiveMaintenanceTicket: false, hasActiveRoomBlock: false, isOccupied: false },
      { roomId: 'r2', roomNumber: '101', floor: '1', zone: null, wing: null, physicalStatus: 'dirty', computedReadiness: 'dirty', isCheckinEligible: false, isAutoAssignEligible: false, isBlockedFromSale: false, isAssignable: false, hasActiveMaintenanceTicket: false, hasActiveRoomBlock: false, isOccupied: false },
    ]);
    const localSvc = makeService(prisma, roomReadiness);

    prisma.housekeepingTask.findMany.mockResolvedValue([]);
    prisma.reservation.findMany.mockResolvedValue([]);

    const result = await localSvc.getPlanningBoard({ propertyId: PROP, floor: '2' });

    // Only floor 2 rooms should be included
    expect(result.rooms.length).toBe(1);
    expect(result.rooms[0].floor).toBe('2');
  });
});

// ═══════════════════════════════════════════════════════════
// 3. STAFF WORKLOAD
// ═══════════════════════════════════════════════════════════
describe('HousekeepingPlanningService — getStaffWorkload', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: HousekeepingPlanningService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('aggregates tasks per staff member', async () => {
    prisma.housekeepingTask.findMany.mockResolvedValue([
      { assigneeUserId: 'staff-1', status: 'pending' },
      { assigneeUserId: 'staff-1', status: 'in_progress' },
      { assigneeUserId: 'staff-2', status: 'completed' },
      { assigneeUserId: 'staff-1', status: 'completed' },
    ]);

    const result = await svc.getStaffWorkload({ propertyId: PROP });

    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
    const staff1 = result.find((s: any) => s.assigneeUserId === 'staff-1');
    expect(staff1).toBeDefined();
    expect(staff1!.total).toBe(3);
    expect(staff1!.pending).toBe(1);
    expect(staff1!.inProgress).toBe(1);
    expect(staff1!.completed).toBe(1);
  });

  it('returns empty array when no tasks', async () => {
    prisma.housekeepingTask.findMany.mockResolvedValue([]);

    const result = await svc.getStaffWorkload({ propertyId: PROP });

    expect(result).toEqual([]);
  });
});
