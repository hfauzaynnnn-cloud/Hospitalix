import { ConflictException, NotFoundException } from '@nestjs/common';
import { NightAuditService } from '../night-audit.service';
import { BusinessDateService } from '../business-date.service';
import { NightAuditValidationService } from '../night-audit-validation.service';
import { NightAuditPostingService } from '../night-audit-posting.service';
import { NightAuditReconciliationService } from '../night-audit-reconciliation.service';

// ---------------------------------------------------------------------------
// Helpers to build mocks
// ---------------------------------------------------------------------------
function buildMockPrisma(overrides: Record<string, any> = {}) {
  const p = {
    businessDateControl: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    folio: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    cashierShift: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    reservationRoom: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    reservation: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    taxConfiguration: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    nightAuditRun: {
      create: jest.fn().mockResolvedValue({ id: 'run-1' }),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    nightAuditRunWarning: {
      createMany: jest.fn(),
    },
    nightAuditStepLog: {
      create: jest.fn().mockResolvedValue({}),
    },
    nightAuditValidationItem: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    nightAuditPostingLink: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'link-1' }),
    },
    nightAuditStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
    },
    payment: { findMany: jest.fn().mockResolvedValue([]) },
    folioPosting: { findFirst: jest.fn().mockResolvedValue(null) },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { updateMany: jest.fn() },
    channelConflict: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(),
    ...overrides,
  } as any;
  p.$transaction.mockImplementation(async (fn: any) => {
    if (typeof fn === 'function') {
      const tx = {
        reservation: { update: jest.fn().mockResolvedValue({}) },
        reservationStatusHistory: { create: jest.fn().mockResolvedValue({}) },
        stayRecord: { updateMany: jest.fn().mockResolvedValue({}) },
      };
      return fn(tx);
    }
  });
  return p;
}

function buildMockAudit() {
  return { recordEvent: jest.fn().mockResolvedValue(undefined) } as any;
}

function buildMockFolios() {
  return { postToFolio: jest.fn().mockResolvedValue({ id: 'posting-1' }) } as any;
}

function buildAll(prisma: any) {
  const audit = buildMockAudit();
  const folios = buildMockFolios();
  const bdService = new BusinessDateService(prisma, audit);
  const validationService = new NightAuditValidationService(prisma, bdService);
  const postingService = new NightAuditPostingService(prisma, folios);
  const reconService = new NightAuditReconciliationService(prisma);
  const service = new NightAuditService(
    prisma, audit, bdService, validationService, postingService, reconService,
  );
  return { service, audit, folios };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('NightAuditService', () => {
  let service: NightAuditService;
  let prisma: ReturnType<typeof buildMockPrisma>;
  let audit: ReturnType<typeof buildMockAudit>;
  let folios: ReturnType<typeof buildMockFolios>;

  const PROP = 'prop-1';
  const USER = 'user-1';
  const BD = new Date('2026-03-17');

  beforeEach(() => {
    prisma = buildMockPrisma();
    const all = buildAll(prisma);
    service = all.service;
    audit = all.audit;
    folios = all.folios;
  });

  // =========================================================================
  // preview (was preflight)
  // =========================================================================
  describe('preview', () => {
    it('returns canProceed=true and collects warnings', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        propertyId: PROP,
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
      });
      prisma.cashierShift.findMany.mockResolvedValue([
        { id: 'shift-1', userId: 'user-2' },
      ]);

      const result = await service.preview(PROP);

      expect(result.canProceed).toBe(true);
      expect(result.businessDate).toBe('2026-03-17');
      expect(result.totalWarning).toBeGreaterThanOrEqual(1);
    });

    it('throws ConflictException if audit is already running', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        propertyId: PROP,
        currentBusinessDate: BD,
        auditStatus: 'posting_in_progress',
        isLocked: false,
      });

      await expect(service.preview(PROP)).rejects.toThrow(ConflictException);
    });

    it('returns empty warnings when everything is clean', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        propertyId: PROP,
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
      });

      const result = await service.preview(PROP);

      expect(result.totalWarning).toBe(0);
    });
  });

  // =========================================================================
  // execute
  // =========================================================================
  describe('execute', () => {
    beforeEach(() => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        propertyId: PROP,
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        closedAt: null,
      });
    });

    it('throws ConflictException if audit is already running', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        propertyId: PROP,
        currentBusinessDate: BD,
        auditStatus: 'posting_in_progress',
        isLocked: false,
      });

      await expect(service.execute(PROP, USER)).rejects.toThrow(
        ConflictException,
      );
    });

    it('completes successfully with no checked-in stays and no no-shows', async () => {
      const result = await service.execute(PROP, USER);

      expect(result.status).toBe('completed');
      expect(result.postingSummary.roomPostings).toBe(0);
      expect(result.postingSummary.noShowsMarked).toBe(0);
      expect(result.businessDate).toBe('2026-03-17');
      expect(result.newBusinessDate).toBe('2026-03-18');
      // Verify date was rolled forward
      expect(prisma.businessDateControl.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            auditStatus: 'open',
          }),
        }),
      );
      // Verify audit event was logged
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'NIGHT_AUDIT_COMPLETED',
        }),
      );
    });

    it('posts room charges for checked-in reservations', async () => {
      prisma.reservation.findMany.mockImplementation(async (args: any) => {
        if (args.where.status === 'checked_in') {
          return [{
            id: 'res-1',
            departureDate: new Date('2026-03-19'),
            rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 200 }] }],
          }];
        }
        return [];
      });

      prisma.folio.findFirst.mockResolvedValue({
        id: 'fol-1',
        propertyId: PROP,
        reservationId: 'res-1',
        status: 'open',
      });

      const result = await service.execute(PROP, USER);

      expect(result.status).toBe('completed');
      expect(result.postingSummary.roomPostings).toBe(1);
      expect(folios.postToFolio).toHaveBeenCalledWith(
        expect.objectContaining({
          folioId: 'fol-1',
          dto: expect.objectContaining({
            code: 'ROOM_RATE',
            amount: 200,
          }),
        }),
      );
    });

    it('handles errors gracefully, resets status, and records failed run', async () => {
      prisma.reservation.findMany.mockRejectedValue(
        new Error('DB connection lost'),
      );

      const result = await service.execute(PROP, USER, { skipPrecheck: true });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toContain('DB connection lost');
      // Status should be reset to open
      expect(prisma.businessDateControl.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ auditStatus: 'open' }),
        }),
      );
      // Audit failure event
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'NIGHT_AUDIT_FAILED',
        }),
      );
    });
  });

  // =========================================================================
  // getRunHistory
  // =========================================================================
  describe('getRunHistory', () => {
    it('returns run history ordered by startedAt desc', async () => {
      const runs = [
        { id: 'run-2', businessDate: new Date('2026-03-18') },
        { id: 'run-1', businessDate: new Date('2026-03-17') },
      ];
      prisma.nightAuditRun.findMany.mockResolvedValue(runs);

      const result = await service.getRunHistory(PROP, 10);

      expect(result).toEqual(runs);
      expect(prisma.nightAuditRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ propertyId: PROP }),
          orderBy: { startedAt: 'desc' },
          take: 10,
        }),
      );
    });
  });

  // =========================================================================
  // getRunById
  // =========================================================================
  describe('getRunById', () => {
    it('returns a specific run', async () => {
      const run = { id: 'run-1', propertyId: PROP, warnings: [], validationItems: [], postingLinks: [], stepLogs: [] };
      prisma.nightAuditRun.findFirst.mockResolvedValue(run);

      const result = await service.getRunById(PROP, 'run-1');

      expect(result).toEqual(run);
    });

    it('throws NotFoundException for missing run', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue(null);

      await expect(service.getRunById(PROP, 'bad-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
