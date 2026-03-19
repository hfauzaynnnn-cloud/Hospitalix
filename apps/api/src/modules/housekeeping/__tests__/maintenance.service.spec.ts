import { MaintenanceService } from '../maintenance.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

const PROP = 'prop-1';
const ROOM = 'room-1';
const USER = 'user-1';
const TICKET = 'ticket-1';

function buildPrisma() {
  return {
    maintenanceTicket: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    maintenanceTicketComment: {
      create: jest.fn(),
    },
    room: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    roomBlock: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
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
  } as any;
}

function buildHousekeeping() {
  return {
    onMaintenanceCompleted: jest.fn().mockResolvedValue(null),
    getStrategy: jest.fn().mockResolvedValue({
      maintenanceAutoBlockMode: 'prompt',
      maintenanceRequiresVerification: true,
      autoGeneratePostMaintenanceClean: true,
    }),
  } as any;
}

function makeService(prisma?: any, audit?: any, hk?: any) {
  return new MaintenanceService(
    prisma ?? buildPrisma(),
    audit ?? buildAudit(),
    buildRoomReadiness(),
    hk ?? buildHousekeeping(),
  );
}

// ═══════════════════════════════════════════════════════════
// 1. CREATE TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — createTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('creates a maintenance ticket successfully', async () => {
    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP });
    prisma.maintenanceTicket.create.mockResolvedValue({
      id: TICKET,
      propertyId: PROP,
      roomId: ROOM,
      status: 'reported',
      category: 'plumbing',
      severity: 'medium',
    });

    const result = await svc.createTicket({
      dto: {
        roomId: ROOM,
        issueDescription: 'Bathroom sink leaks',
        category: 'plumbing',
        severity: 'medium',
      },
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(result.id).toBe(TICKET);
    expect(result.status).toBe('reported');
    expect(prisma.maintenanceTicket.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          propertyId: PROP,
          roomId: ROOM,
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'MAINTENANCE_TICKET_CREATED',
        entityType: 'maintenance_ticket',
      }),
    );
  });

  it('creates ticket with room block when autoBlockMode is auto', async () => {
    const hk = buildHousekeeping();
    hk.getStrategy.mockResolvedValue({
      maintenanceAutoBlockMode: 'auto',
      maintenanceRequiresVerification: true,
    });
    const localSvc = makeService(prisma, buildAudit(), hk);

    prisma.room.findFirst.mockResolvedValue({ id: ROOM, propertyId: PROP });
    prisma.maintenanceTicket.create.mockResolvedValue({
      id: TICKET, status: 'reported', severity: 'critical', roomBlockId: null, roomId: ROOM,
    });
    prisma.roomBlock.create.mockResolvedValue({ id: 'block-1' });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, roomBlockId: 'block-1',
    });

    await localSvc.createTicket({
      dto: {
        roomId: ROOM,
        issueDescription: 'Major flood',
        category: 'plumbing',
        severity: 'critical',
        requiresRoomBlock: true,
      },
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(prisma.roomBlock.create).toHaveBeenCalled();
  });

  it('throws NotFoundException when room not in property', async () => {
    prisma.room.findFirst.mockResolvedValue(null);

    await expect(
      svc.createTicket({
        dto: { roomId: 'bad', issueDescription: 'y', category: 'plumbing', severity: 'low' },
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. ACKNOWLEDGE TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — acknowledgeTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('acknowledges a reported ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'reported',
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'acknowledged',
    });

    const result = await svc.acknowledgeTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER, notes: 'On it',
    });

    expect(result.status).toBe('acknowledged');
  });

  it('rejects acknowledging a non-reported ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'in_progress',
    });

    await expect(
      svc.acknowledgeTicket({ ticketId: TICKET, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. START TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — startTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('starts an acknowledged ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'acknowledged',
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'in_progress',
    });

    const result = await svc.startTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER,
    });

    expect(result.status).toBe('in_progress');
  });

  it('rejects starting a closed ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'closed',
    });

    await expect(
      svc.startTicket({ ticketId: TICKET, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. RESOLVE TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — resolveTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('resolves an in_progress ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'in_progress', roomBlockId: null,
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'resolved',
    });

    const result = await svc.resolveTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER,
      resolutionNotes: 'Fixed the pipe',
    });

    expect(result.status).toBe('resolved');
  });

  it('releases room block when resolving', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'in_progress', roomBlockId: 'block-1', roomId: ROOM,
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'resolved',
    });
    prisma.roomBlock.findUnique.mockResolvedValue({ id: 'block-1', roomId: ROOM, isActive: true });
    prisma.roomBlock.update.mockResolvedValue({});

    await svc.resolveTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER,
      resolutionNotes: 'Done',
    });

    expect(prisma.roomBlock.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'block-1' } }),
    );
  });

  it('rejects resolving a closed ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'closed',
    });

    await expect(
      svc.resolveTicket({ ticketId: TICKET, propertyId: PROP, actorUserId: USER, resolutionNotes: 'x' }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. VERIFY TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — verifyTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('verifies a resolved ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'resolved',
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'verified',
    });

    const result = await svc.verifyTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER, notes: 'Confirmed',
    });

    expect(result.status).toBe('verified');
  });

  it('rejects verifying non-resolved ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'in_progress',
    });

    await expect(
      svc.verifyTicket({ ticketId: TICKET, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 6. CLOSE TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — closeTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let hk: ReturnType<typeof buildHousekeeping>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    hk = buildHousekeeping();
    svc = makeService(prisma, buildAudit(), hk);
  });

  it('closes a verified ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, roomId: ROOM, status: 'verified', roomBlockId: null,
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'closed',
    });

    const result = await svc.closeTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER,
    });

    expect(result.status).toBe('closed');
  });

  it('rejects closing a reported ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'reported',
    });

    await expect(
      svc.closeTicket({ ticketId: TICKET, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 7. CANCEL TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — cancelTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('cancels a reported ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'reported', roomBlockId: null,
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'cancelled',
    });

    const result = await svc.cancelTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER,
    });

    expect(result.status).toBe('cancelled');
  });

  it('releases room block when cancelling', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'acknowledged', roomBlockId: 'block-1',
    });
    prisma.maintenanceTicket.update.mockResolvedValue({
      id: TICKET, status: 'cancelled',
    });
    prisma.roomBlock.findUnique.mockResolvedValue({ id: 'block-1', roomId: ROOM, isActive: true });
    prisma.roomBlock.update.mockResolvedValue({});

    await svc.cancelTicket({
      ticketId: TICKET, propertyId: PROP, actorUserId: USER,
    });

    expect(prisma.roomBlock.findUnique).toHaveBeenCalled();
  });

  it('rejects cancelling a closed ticket', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({
      id: TICKET, propertyId: PROP, status: 'closed',
    });

    await expect(
      svc.cancelTicket({ ticketId: TICKET, propertyId: PROP, actorUserId: USER }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 8. LIST & GET TICKET
// ═══════════════════════════════════════════════════════════
describe('MaintenanceService — listTickets / getTicket', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: MaintenanceService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma);
  });

  it('lists tickets with no filters', async () => {
    prisma.maintenanceTicket.findMany.mockResolvedValue([]);
    await svc.listTickets({ propertyId: PROP });
    expect(prisma.maintenanceTicket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { propertyId: PROP } }),
    );
  });

  it('applies filters', async () => {
    prisma.maintenanceTicket.findMany.mockResolvedValue([]);
    await svc.listTickets({ propertyId: PROP, roomId: ROOM, status: 'reported', severity: 'high' });
    expect(prisma.maintenanceTicket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ roomId: ROOM, status: 'reported', severity: 'high' }),
      }),
    );
  });

  it('gets a single ticket by id', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue({ id: TICKET, propertyId: PROP });
    const result = await svc.getTicket(TICKET, PROP);
    expect(result.id).toBe(TICKET);
  });

  it('throws NotFoundException when ticket not found', async () => {
    prisma.maintenanceTicket.findFirst.mockResolvedValue(null);
    await expect(svc.getTicket('bad', PROP)).rejects.toThrow(NotFoundException);
  });
});
