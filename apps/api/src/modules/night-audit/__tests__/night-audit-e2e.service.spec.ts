import { ConflictException, NotFoundException } from '@nestjs/common';
import { NightAuditService } from '../night-audit.service';
import { BusinessDateService } from '../business-date.service';
import { NightAuditValidationService } from '../night-audit-validation.service';
import { NightAuditPostingService } from '../night-audit-posting.service';
import { NightAuditReconciliationService } from '../night-audit-reconciliation.service';

// ── Helpers ──────────────────────────────────────────────────

function buildMockPrisma(overrides: Record<string, any> = {}) {
  return {
    businessDateControl: {
      findUnique: jest.fn(),
      update: jest.fn(),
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
    reservation: { findMany: jest.fn().mockResolvedValue([]) },
    reservationRoom: { findMany: jest.fn().mockResolvedValue([]) },
    folio: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    folioPosting: { findFirst: jest.fn().mockResolvedValue(null) },
    cashierShift: { findMany: jest.fn().mockResolvedValue([]) },
    payment: { findMany: jest.fn().mockResolvedValue([]) },
    taxConfiguration: { findMany: jest.fn().mockResolvedValue([]) },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { updateMany: jest.fn() },
    channelConflict: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn().mockImplementation(async (fn: any) => {
      if (typeof fn === 'function') return fn(buildMockPrisma(overrides));
    }),
    ...overrides,
  } as any;
}

function buildMockAudit() {
  return { recordEvent: jest.fn().mockResolvedValue(undefined) } as any;
}

function buildMockFolios() {
  return { postToFolio: jest.fn().mockResolvedValue({ id: 'posting-1' }) } as any;
}

function buildServices(prisma: any) {
  const audit = buildMockAudit();
  const folios = buildMockFolios();

  const bdService = new BusinessDateService(prisma, audit);
  const validationService = new NightAuditValidationService(prisma, bdService);
  const postingService = new NightAuditPostingService(prisma, folios);
  const reconService = new NightAuditReconciliationService(prisma);
  const nightAuditService = new NightAuditService(
    prisma, audit, bdService, validationService, postingService, reconService,
  );

  return { nightAuditService, bdService, validationService, postingService, reconService, audit, folios };
}

const PROP = 'prop-1';
const USER = 'user-1';
const BD = new Date('2026-03-17');

// ── Orchestrator Tests ───────────────────────────────────────

describe('NightAuditService (orchestrator)', () => {
  let prisma: any;
  let svc: ReturnType<typeof buildServices>;

  beforeEach(() => {
    prisma = buildMockPrisma();
    svc = buildServices(prisma);
  });

  describe('preview', () => {
    it('should return pre-check result', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
      });

      const result = await svc.nightAuditService.preview(PROP);
      expect(result.canProceed).toBe(true);
      expect(result.businessDate).toBe('2026-03-17');
    });

    it('should throw if audit is already running', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'posting_in_progress',
        isLocked: false,
      });

      await expect(svc.nightAuditService.preview(PROP)).rejects.toThrow(ConflictException);
    });
  });

  describe('execute — happy path', () => {
    beforeEach(() => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        closedAt: null,
      });
    });

    it('should complete full audit with no in-house reservations', async () => {
      const result = await svc.nightAuditService.execute(PROP, USER);

      expect(result.status).toBe('completed');
      expect(result.businessDate).toBe('2026-03-17');
      expect(result.newBusinessDate).toBe('2026-03-18');
      expect(result.postingSummary.roomPostings).toBe(0);
      expect(result.postingSummary.noShowsMarked).toBe(0);

      // Verify step logs
      expect(result.stepLogs.length).toBeGreaterThanOrEqual(4);
      expect(result.stepLogs.find((s: any) => s.stepName === 'precheck')?.status).toBe('completed');
      expect(result.stepLogs.find((s: any) => s.stepName === 'posting')?.status).toBe('completed');
      expect(result.stepLogs.find((s: any) => s.stepName === 'roll_forward')?.status).toBe('completed');
    });

    it('should post room charges for in-house reservation', async () => {
      prisma.reservation.findMany.mockImplementation(async (args: any) => {
        if (args.where.status === 'checked_in') {
          return [{
            id: 'r-1',
            departureDate: new Date('2026-03-19'),
            rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 200 }] }],
          }];
        }
        return [];
      });
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await svc.nightAuditService.execute(PROP, USER);

      expect(result.status).toBe('completed');
      expect(result.postingSummary.roomPostings).toBe(1);
      expect(result.postingSummary.totalRoomRevenue).toBe(200);
      expect(svc.folios.postToFolio).toHaveBeenCalledWith(
        expect.objectContaining({
          dto: expect.objectContaining({ code: 'ROOM_RATE', amount: 200 }),
        }),
      );
    });

    it('should skip precheck when skipPrecheck=true', async () => {
      const result = await svc.nightAuditService.execute(PROP, USER, { skipPrecheck: true });

      expect(result.status).toBe('completed');
      expect(result.stepLogs.find((s: any) => s.stepName === 'precheck')?.status).toBe('skipped');
    });

    it('should audit log the completed run', async () => {
      await svc.nightAuditService.execute(PROP, USER);

      expect(svc.audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'NIGHT_AUDIT_COMPLETED',
          entityType: 'night_audit_run',
        }),
      );
    });
  });

  describe('execute — validation failure', () => {
    it('should return validation_failed when blocking items exist', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
      });
      // Simulate an existing completed run (duplicate_run blocking)
      prisma.nightAuditRun.findFirst.mockResolvedValue({ id: 'prev-run', status: 'completed' });

      const result = await svc.nightAuditService.execute(PROP, USER);

      expect(result.status).toBe('validation_failed');
      expect(result.validationSummary.blockingCount).toBeGreaterThan(0);
      expect(result.errorMessage).toContain('blocking');
    });

    it('should force complete despite blocking items', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        closedAt: null,
      });
      prisma.nightAuditRun.findFirst.mockResolvedValue({ id: 'prev-run', status: 'completed' });

      const result = await svc.nightAuditService.execute(PROP, USER, {
        forceCompletion: true,
        overrideReason: 'Manager override',
      });

      expect(result.status).toBe('completed');
      expect(svc.audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NIGHT_AUDIT_FORCE_COMPLETION' }),
      );
    });
  });

  describe('execute — guards', () => {
    it('should throw ConflictException if audit already running', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'posting_in_progress',
        isLocked: false,
      });

      await expect(svc.nightAuditService.execute(PROP, USER)).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if business date locked', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: true,
      });

      await expect(svc.nightAuditService.execute(PROP, USER)).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException on duplicate run (P2002)', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
      });
      prisma.nightAuditRun.create.mockRejectedValue({ code: 'P2002' });

      await expect(svc.nightAuditService.execute(PROP, USER)).rejects.toThrow(ConflictException);
    });
  });

  describe('execute — error handling', () => {
    it('should handle posting failure and return failed status', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
      });

      // Make posting service throw
      prisma.reservation.findMany.mockRejectedValue(new Error('DB connection lost'));

      const result = await svc.nightAuditService.execute(PROP, USER, { skipPrecheck: true });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toContain('DB connection lost');
      expect(svc.audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NIGHT_AUDIT_FAILED' }),
      );
    });
  });

  describe('execute — strategy integration', () => {
    beforeEach(() => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        closedAt: null,
      });
    });

    it('should skip roll forward when autoRollForward=false', async () => {
      prisma.nightAuditStrategy.findUnique.mockResolvedValue({
        autoPostRoomCharges: true,
        autoPostPackageCharges: true,
        requireZeroBlockingItems: true,
        allowWarningOnlyCompletion: true,
        requireRoomAssignment: false,
        blockOnUnresolvedConflicts: false,
        autoRollForward: false,
        autoRunEnabled: false,
        checkoutCutoffHour: null,
        postNoShowFee: true,
      });

      const result = await svc.nightAuditService.execute(PROP, USER);

      expect(result.status).toBe('completed');
      expect(result.newBusinessDate).toBe('2026-03-17'); // Not rolled forward
      expect(result.stepLogs.find((s: any) => s.stepName === 'roll_forward')?.status).toBe('skipped');
    });
  });

  describe('getRunHistory', () => {
    it('should return run history', async () => {
      prisma.nightAuditRun.findMany.mockResolvedValue([{ id: 'run-1' }]);
      const result = await svc.nightAuditService.getRunHistory(PROP, 10);
      expect(result).toHaveLength(1);
    });

    it('should filter by status', async () => {
      prisma.nightAuditRun.findMany.mockResolvedValue([]);
      await svc.nightAuditService.getRunHistory(PROP, 10, 'completed');
      expect(prisma.nightAuditRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { propertyId: PROP, status: 'completed' },
        }),
      );
    });
  });

  describe('getRunById', () => {
    it('should return run with includes', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue({
        id: 'run-1',
        warnings: [],
        validationItems: [],
        postingLinks: [],
        stepLogs: [],
      });

      const result = await svc.nightAuditService.getRunById(PROP, 'run-1');
      expect(result.id).toBe('run-1');
    });

    it('should throw NotFoundException if not found', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue(null);
      await expect(svc.nightAuditService.getRunById(PROP, 'nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('acknowledgeValidationItem', () => {
    it('should acknowledge and audit log', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'open',
      });
      prisma.nightAuditValidationItem.update.mockResolvedValue({
        id: 'vi-1',
        status: 'acknowledged',
      });

      const result = await svc.nightAuditService.acknowledgeValidationItem('vi-1', USER, 'Noted');
      expect(result.status).toBe('acknowledged');
      expect(svc.audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NIGHT_AUDIT_VALIDATION_ACKNOWLEDGED' }),
      );
    });
  });

  describe('overrideValidationItem', () => {
    it('should override and audit log', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'open',
      });
      prisma.nightAuditValidationItem.update.mockResolvedValue({
        id: 'vi-1',
        status: 'overridden',
      });

      const result = await svc.nightAuditService.overrideValidationItem('vi-1', USER, 'Manager override');
      expect(result.status).toBe('overridden');
      expect(svc.audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NIGHT_AUDIT_VALIDATION_OVERRIDDEN' }),
      );
    });
  });

  describe('getReconciliationSummary', () => {
    it('should return summary for a completed run', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue({
        id: 'run-1',
        businessDate: BD,
        totalCharges: 500,
        reservationsSkipped: 1,
      });
      prisma.nightAuditRun.findUnique.mockResolvedValue({
        id: 'run-1',
        totalCharges: 500,
        reservationsSkipped: 1,
      });

      const result = await svc.nightAuditService.getReconciliationSummary(PROP, 'run-1');
      expect(result.businessDate).toBe('2026-03-17');
      expect(result.paymentSummary).toBeDefined();
    });

    it('should throw if run not found', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue(null);
      await expect(
        svc.nightAuditService.getReconciliationSummary(PROP, 'nope'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('retryStep', () => {
    it('should allow retry of a failed run', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue({
        id: 'run-failed',
        propertyId: PROP,
        status: 'failed',
      });
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        closedAt: null,
      });
      prisma.nightAuditRun.create.mockResolvedValue({ id: 'run-retry' });

      const result = await svc.nightAuditService.retryStep(PROP, 'run-failed', 'posting', USER);

      expect(result.status).toBe('completed');
      expect(svc.audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NIGHT_AUDIT_STEP_RETRY' }),
      );
    });

    it('should reject retry of a completed run', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue({
        id: 'run-done',
        status: 'completed',
      });

      await expect(
        svc.nightAuditService.retryStep(PROP, 'run-done', 'posting', USER),
      ).rejects.toThrow('Can only retry');
    });
  });

  describe('forceComplete', () => {
    it('should force complete with audit trail', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        closedAt: null,
      });

      const result = await svc.nightAuditService.forceComplete(PROP, USER, 'Emergency close');
      expect(result.status).toBe('completed');
    });
  });
});

// ── E2E Integration Test ─────────────────────────────────────

describe('Night Audit E2E Integration', () => {
  it('should complete full workflow: create BD → reservation → preview → audit → verify', async () => {
    const prisma = buildMockPrisma();
    const svc = buildServices(prisma);

    // 1. Setup: business date is open
    prisma.businessDateControl.findUnique.mockResolvedValue({
      propertyId: PROP,
      currentBusinessDate: BD,
      auditStatus: 'open',
      isLocked: false,
      openedAt: new Date(),
      closedAt: null,
      lastAuditRun: null,
      notes: null,
    });

    // 2. In-house reservation with daily rate
    prisma.reservation.findMany.mockImplementation(async (args: any) => {
      if (args.where.status === 'checked_in' && !args.where.departureDate && !args.where.stayRecord) {
        return [{
          id: 'res-1',
          confirmationNumber: 'CN-E2E',
          departureDate: new Date('2026-03-20'),
          rooms: [{
            id: 'rr-e2e',
            dailyRates: [{ rateAmount: 250.00 }],
          }],
        }];
      }
      return [];
    });
    prisma.folio.findFirst.mockResolvedValue({ id: 'folio-e2e' });

    // 3. Preview
    const preview = await svc.nightAuditService.preview(PROP);
    expect(preview.canProceed).toBe(true);
    expect(preview.businessDate).toBe('2026-03-17');

    // 4. Run audit
    const result = await svc.nightAuditService.execute(PROP, USER);

    // 5. Verify results
    expect(result.status).toBe('completed');
    expect(result.businessDate).toBe('2026-03-17');
    expect(result.newBusinessDate).toBe('2026-03-18');
    expect(result.postingSummary.roomPostings).toBe(1);
    expect(result.postingSummary.totalRoomRevenue).toBe(250);

    // 6. Verify business date was rolled forward
    expect(prisma.businessDateControl.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          auditStatus: 'open',
          isLocked: false,
        }),
      }),
    );

    // 7. Verify folio posting was made
    expect(svc.folios.postToFolio).toHaveBeenCalledWith(
      expect.objectContaining({
        folioId: 'folio-e2e',
        dto: expect.objectContaining({
          code: 'ROOM_RATE',
          amount: 250,
        }),
      }),
    );

    // 8. Verify posting link was created
    expect(prisma.nightAuditPostingLink.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reservationId: 'res-1',
        folioId: 'folio-e2e',
        postingType: 'room_revenue',
        amount: 250,
      }),
    });

    // 9. Verify audit events
    expect(svc.audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'NIGHT_AUDIT_COMPLETED' }),
    );
    expect(svc.audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BUSINESS_DATE_ROLLED_FORWARD' }),
    );

    // 10. Verify run was finalized
    expect(prisma.nightAuditRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'completed',
          roomPostings: 1,
          totalRoomRevenue: 250,
        }),
      }),
    );

    // 11. Verify step logs were created
    const stepLogCalls = prisma.nightAuditStepLog.create.mock.calls;
    const stepNames = stepLogCalls.map((c: any) => c[0].data.stepName);
    expect(stepNames).toContain('precheck');
    expect(stepNames).toContain('posting');
    expect(stepNames).toContain('no_show');
    expect(stepNames).toContain('reconciliation');
    expect(stepNames).toContain('roll_forward');
  });
});
