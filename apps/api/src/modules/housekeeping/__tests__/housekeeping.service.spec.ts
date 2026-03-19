import { HousekeepingService } from '../housekeeping.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

const PROP = 'prop-1';
const ROOM = 'room-1';
const USER = 'user-1';
const TASK = 'task-1';

function buildPrisma() {
  return {
    room: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    housekeepingTask: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    reservationRoom: {
      findMany: jest.fn(),
    },
    reservation: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    businessDateControl: {
      findUnique: jest.fn().mockResolvedValue({ currentBusinessDate: new Date('2026-03-19') }),
    },
    housekeepingStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
  } as any;
}

function buildAudit() {
  return { recordEvent: jest.fn() } as any;
}

function buildRoomReadiness() {
  return {
    updateRoomStatus: jest.fn().mockResolvedValue({}),
    resolveRoomReadiness: jest.fn(),
    resolveAllRoomReadiness: jest.fn(),
    isCheckinEligible: jest.fn(),
    overrideRoomReadiness: jest.fn(),
  } as any;
}

function makeService(prisma: any, audit: any, roomReadiness?: any) {
  return new HousekeepingService(prisma, audit, roomReadiness ?? buildRoomReadiness());
}

// ═══════════════════════════════════════════════════════════
// 1. CREATE TASK
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — createTask', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('creates a task successfully', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP });
    prisma.housekeepingTask.create.mockResolvedValue({
      id: TASK,
      propertyId: PROP,
      roomId: ROOM,
      taskType: 'checkout_clean',
      status: 'pending',
      scheduledDate: new Date('2026-03-19'),
      assigneeUserId: null,
      sourceTrigger: 'manual',
    });

    const result = await svc.createTask({
      dto: {
        roomId: ROOM,
        taskType: 'checkout_clean' as any,
        scheduledDate: '2026-03-19',
      },
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(result.id).toBe(TASK);
    expect(prisma.housekeepingTask.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          propertyId: PROP,
          roomId: ROOM,
          taskType: 'checkout_clean',
          status: 'pending',
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'HOUSEKEEPING_TASK_CREATED',
        entityType: 'housekeeping_task',
      }),
    );
  });

  it('creates a task with assignee (auto-sets to assigned)', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP });
    prisma.housekeepingTask.create.mockResolvedValue({
      id: TASK,
      assigneeUserId: 'staff-1',
      status: 'assigned',
    });

    await svc.createTask({
      dto: {
        roomId: ROOM,
        taskType: 'stayover_clean' as any,
        scheduledDate: '2026-03-19',
        assigneeUserId: 'staff-1',
        priority: 'high',
        notes: 'VIP guest',
      },
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(prisma.housekeepingTask.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          assigneeUserId: 'staff-1',
          priority: 'high',
          notes: 'VIP guest',
          status: 'assigned',
        }),
      }),
    );
  });

  it('throws NotFoundException when room not in property', async () => {
    prisma.room.findFirst.mockResolvedValue(null);

    await expect(
      svc.createTask({
        dto: {
          roomId: 'bad-room',
          taskType: 'checkout_clean' as any,
          scheduledDate: '2026-03-19',
        },
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. ASSIGN TASK
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — assignTask', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('assigns a pending task and moves to assigned', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, status: 'pending', assigneeUserId: null,
    });
    prisma.housekeepingTask.update.mockResolvedValue({
      id: TASK, status: 'assigned', assigneeUserId: 'staff-1',
    });

    const result = await svc.assignTask({
      taskId: TASK, propertyId: PROP, assigneeUserId: 'staff-1', actorUserId: USER,
    });

    expect(result.status).toBe('assigned');
    expect(result.assigneeUserId).toBe('staff-1');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'HOUSEKEEPING_TASK_ASSIGNED',
        afterState: expect.objectContaining({ status: 'assigned' }),
      }),
    );
  });

  it('throws NotFoundException when task not found', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue(null);
    await expect(
      svc.assignTask({ taskId: 'bad', propertyId: PROP, assigneeUserId: 'staff-1', actorUserId: USER }),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws BadRequestException when assigning completed task', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({ id: TASK, propertyId: PROP, status: 'completed' });
    await expect(
      svc.assignTask({ taskId: TASK, propertyId: PROP, assigneeUserId: 'staff-1', actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when assigning cancelled task', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({ id: TASK, propertyId: PROP, status: 'cancelled' });
    await expect(
      svc.assignTask({ taskId: TASK, propertyId: PROP, assigneeUserId: 'staff-1', actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. START TASK
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — startTask', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('starts an assigned task', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, status: 'assigned', assigneeUserId: 'staff-1', assignedAt: new Date(), notes: null,
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'in_progress' });

    const result = await svc.startTask({ taskId: TASK, propertyId: PROP, actorUserId: USER });
    expect(result.status).toBe('in_progress');
  });

  it('starts a pending task (auto-assigns to actor)', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, status: 'pending', assigneeUserId: null, assignedAt: null, notes: null,
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'in_progress' });

    await svc.startTask({ taskId: TASK, propertyId: PROP, actorUserId: USER });
    expect(prisma.housekeepingTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ assigneeUserId: USER }),
      }),
    );
  });

  it('rejects starting a completed task', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({ id: TASK, propertyId: PROP, status: 'completed' });
    await expect(
      svc.startTask({ taskId: TASK, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. COMPLETE TASK
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — completeTask', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let roomReadiness: ReturnType<typeof buildRoomReadiness>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    roomReadiness = buildRoomReadiness();
    svc = makeService(prisma, audit, roomReadiness);
  });

  it('completes an in_progress cleaning task and sets room to clean', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, roomId: ROOM, status: 'in_progress', taskType: 'checkout_clean', notes: null,
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'completed' });

    const result = await svc.completeTask({ taskId: TASK, propertyId: PROP, actorUserId: USER });

    expect(result.status).toBe('completed');
    expect(roomReadiness.updateRoomStatus).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: ROOM, newStatus: 'clean' }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'HOUSEKEEPING_TASK_COMPLETED' }),
    );
  });

  it('completes an inspection task and sets room to inspected', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, roomId: ROOM, status: 'in_progress', taskType: 'inspection', notes: null,
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'completed' });

    await svc.completeTask({ taskId: TASK, propertyId: PROP, actorUserId: USER });

    expect(roomReadiness.updateRoomStatus).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: ROOM, newStatus: 'inspected' }),
    );
  });

  it('does NOT change room status for non-cleaning task types', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, roomId: ROOM, status: 'in_progress', taskType: 'turndown', notes: null,
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'completed' });

    await svc.completeTask({ taskId: TASK, propertyId: PROP, actorUserId: USER });

    expect(roomReadiness.updateRoomStatus).not.toHaveBeenCalled();
  });

  it('throws when task already completed', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({ id: TASK, propertyId: PROP, status: 'completed' });
    await expect(
      svc.completeTask({ taskId: TASK, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when task is cancelled', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({ id: TASK, propertyId: PROP, status: 'cancelled' });
    await expect(
      svc.completeTask({ taskId: TASK, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when task not found', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue(null);
    await expect(
      svc.completeTask({ taskId: 'bad', propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. INSPECT TASK
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — inspectTask', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let roomReadiness: ReturnType<typeof buildRoomReadiness>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    roomReadiness = buildRoomReadiness();
    svc = makeService(prisma, buildAudit(), roomReadiness);
  });

  it('passes inspection → room inspected', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, roomId: ROOM, status: 'completed',
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'inspected' });

    const result = await svc.inspectTask({
      taskId: TASK, propertyId: PROP, actorUserId: USER, passed: true, inspectionNotes: 'Good',
    });

    expect(result.status).toBe('inspected');
    expect(roomReadiness.updateRoomStatus).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: ROOM, newStatus: 'inspected' }),
    );
  });

  it('fails inspection → room back to dirty', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, roomId: ROOM, status: 'completed',
    });
    prisma.housekeepingTask.update.mockResolvedValue({ id: TASK, status: 'inspection_failed' });

    const result = await svc.inspectTask({
      taskId: TASK, propertyId: PROP, actorUserId: USER, passed: false, inspectionNotes: 'Stains',
    });

    expect(result.status).toBe('inspection_failed');
    expect(roomReadiness.updateRoomStatus).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: ROOM, newStatus: 'dirty', isOverride: true }),
    );
  });

  it('rejects inspecting a non-completed task', async () => {
    prisma.housekeepingTask.findFirst.mockResolvedValue({
      id: TASK, propertyId: PROP, status: 'in_progress',
    });
    await expect(
      svc.inspectTask({ taskId: TASK, propertyId: PROP, actorUserId: USER, passed: true }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 6. ROOM STATUS TRANSITIONS (delegates to RoomReadinessService)
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — updateRoomStatus', () => {
  let roomReadiness: ReturnType<typeof buildRoomReadiness>;
  let svc: HousekeepingService;

  beforeEach(() => {
    roomReadiness = buildRoomReadiness();
    svc = makeService(buildPrisma(), buildAudit(), roomReadiness);
  });

  it('delegates to roomReadiness.updateRoomStatus', async () => {
    roomReadiness.updateRoomStatus.mockResolvedValue({ id: ROOM, status: 'clean' });

    const result = await svc.updateRoomStatus({
      roomId: ROOM, propertyId: PROP, newStatus: 'clean', actorUserId: USER,
    });

    expect(result.status).toBe('clean');
    expect(roomReadiness.updateRoomStatus).toHaveBeenCalledWith({
      roomId: ROOM, propertyId: PROP, newStatus: 'clean', actorUserId: USER,
    });
  });
});

// ═══════════════════════════════════════════════════════════
// 7. CHECKOUT AUTO-GENERATION
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — onCheckout', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let roomReadiness: ReturnType<typeof buildRoomReadiness>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    roomReadiness = buildRoomReadiness();
    svc = makeService(prisma, buildAudit(), roomReadiness);
  });

  it('marks rooms dirty and creates departure_clean tasks', async () => {
    prisma.reservationRoom.findMany.mockResolvedValue([
      { roomId: 'room-a' },
      { roomId: 'room-b' },
    ]);
    prisma.housekeepingTask.findFirst.mockResolvedValue(null); // no existing
    prisma.housekeepingTask.create.mockResolvedValue({ id: 'new-task' });

    const result = await svc.onCheckout({
      reservationId: 'res-1', propertyId: PROP, actorUserId: USER,
    });

    expect(result).toHaveLength(2);
    expect(roomReadiness.updateRoomStatus).toHaveBeenCalledTimes(2);
    expect(prisma.housekeepingTask.create).toHaveBeenCalledTimes(2);
    expect(prisma.housekeepingTask.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          taskType: 'departure_clean',
          sourceTrigger: 'checkout',
          priority: 'high',
        }),
      }),
    );
  });

  it('skips rooms with null roomId', async () => {
    prisma.reservationRoom.findMany.mockResolvedValue([{ roomId: null }, { roomId: 'room-c' }]);
    prisma.housekeepingTask.findFirst.mockResolvedValue(null);
    prisma.housekeepingTask.create.mockResolvedValue({ id: 'new-task' });

    const result = await svc.onCheckout({
      reservationId: 'res-2', propertyId: PROP, actorUserId: USER,
    });

    expect(result).toHaveLength(1);
  });

  it('is idempotent — skips if departure_clean already exists', async () => {
    prisma.reservationRoom.findMany.mockResolvedValue([{ roomId: 'room-a' }]);
    prisma.housekeepingTask.findFirst.mockResolvedValue({ id: 'existing-task' }); // already exists

    const result = await svc.onCheckout({
      reservationId: 'res-3', propertyId: PROP, actorUserId: USER,
    });

    expect(result).toHaveLength(0);
    expect(prisma.housekeepingTask.create).not.toHaveBeenCalled();
  });

  it('skips if autoGenerateDepartureClean is false', async () => {
    prisma.housekeepingStrategy.findUnique.mockResolvedValue({
      autoGenerateDepartureClean: false,
      autoGenerateStayoverTasks: true,
      autoGeneratePostMaintenanceClean: true,
      dndSkipsCleaning: true,
      turndownEnabled: false,
    });
    prisma.reservationRoom.findMany.mockResolvedValue([{ roomId: 'room-a' }]);

    const result = await svc.onCheckout({
      reservationId: 'res-4', propertyId: PROP, actorUserId: USER,
    });

    expect(result).toEqual([]);
    expect(prisma.housekeepingTask.create).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════
// 8. TASK LIST FILTERING
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — listTasks', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('queries with no filters', async () => {
    prisma.housekeepingTask.findMany.mockResolvedValue([]);
    await svc.listTasks({ propertyId: PROP });
    expect(prisma.housekeepingTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { propertyId: PROP } }),
    );
  });

  it('applies status filter', async () => {
    prisma.housekeepingTask.findMany.mockResolvedValue([]);
    await svc.listTasks({ propertyId: PROP, status: 'pending' });
    expect(prisma.housekeepingTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: 'pending' }) }),
    );
  });

  it('applies taskType filter', async () => {
    prisma.housekeepingTask.findMany.mockResolvedValue([]);
    await svc.listTasks({ propertyId: PROP, taskType: 'turndown' });
    expect(prisma.housekeepingTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ taskType: 'turndown' }) }),
    );
  });

  it('applies multiple filters simultaneously', async () => {
    prisma.housekeepingTask.findMany.mockResolvedValue([]);
    await svc.listTasks({
      propertyId: PROP, status: 'in_progress', assigneeUserId: 'staff-2', date: '2026-03-20',
    });
    expect(prisma.housekeepingTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          propertyId: PROP, status: 'in_progress',
          assigneeUserId: 'staff-2', scheduledDate: new Date('2026-03-20'),
        }),
      }),
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 9. DASHBOARD
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — getDashboard', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('returns room status summary and task counts', async () => {
    prisma.room.findMany.mockResolvedValue([
      { status: 'clean' }, { status: 'clean' },
      { status: 'dirty' }, { status: 'inspected' },
      { status: 'dirty' }, { status: 'out_of_order' },
    ]);
    prisma.housekeepingTask.count
      .mockResolvedValueOnce(5)   // pending
      .mockResolvedValueOnce(2)   // assigned
      .mockResolvedValueOnce(3)   // in_progress
      .mockResolvedValueOnce(12)  // completedToday
      .mockResolvedValueOnce(4);  // inspectedToday

    const result = await svc.getDashboard(PROP);

    expect(result.propertyId).toBe(PROP);
    expect(result.totalRooms).toBe(6);
    expect(result.byStatus).toEqual({ clean: 2, dirty: 2, inspected: 1, out_of_order: 1 });
    expect(result.pendingTasks).toBe(5);
    expect(result.assignedTasks).toBe(2);
    expect(result.inProgressTasks).toBe(3);
    expect(result.completedToday).toBe(12);
    expect(result.inspectedToday).toBe(4);
  });

  it('returns zeroes when property has no rooms', async () => {
    prisma.room.findMany.mockResolvedValue([]);
    prisma.housekeepingTask.count.mockResolvedValue(0);

    const result = await svc.getDashboard(PROP);

    expect(result.totalRooms).toBe(0);
    expect(result.byStatus).toEqual({});
    expect(result.pendingTasks).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 10. STRATEGY
// ═══════════════════════════════════════════════════════════
describe('HousekeepingService — getStrategy', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: HousekeepingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('returns defaults when no strategy exists', async () => {
    prisma.housekeepingStrategy.findUnique.mockResolvedValue(null);
    const result = await svc.getStrategy(PROP);
    expect(result.inspectionRequiredBeforeReady).toBe(true);
    expect(result.autoGenerateDepartureClean).toBe(true);
    expect(result.turndownEnabled).toBe(false);
  });

  it('returns saved strategy', async () => {
    prisma.housekeepingStrategy.findUnique.mockResolvedValue({
      propertyId: PROP,
      inspectionRequiredBeforeReady: false,
      turndownEnabled: true,
    });
    const result = await svc.getStrategy(PROP);
    expect(result.inspectionRequiredBeforeReady).toBe(false);
    expect(result.turndownEnabled).toBe(true);
  });
});
