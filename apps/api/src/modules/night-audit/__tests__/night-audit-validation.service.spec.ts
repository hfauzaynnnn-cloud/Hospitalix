import { NightAuditValidationService } from '../night-audit-validation.service';
import { NightAuditStrategyConfig } from '../business-date.service';

const DEFAULT_STRATEGY: NightAuditStrategyConfig = {
  autoPostRoomCharges: true,
  autoPostPackageCharges: true,
  requireZeroBlockingItems: true,
  allowWarningOnlyCompletion: true,
  requireRoomAssignment: false,
  blockOnUnresolvedConflicts: false,
  autoRollForward: true,
  autoRunEnabled: false,
  checkoutCutoffHour: null,
  postNoShowFee: true,
};

function buildMockPrisma(overrides: Record<string, any> = {}) {
  return {
    reservationRoom: { findMany: jest.fn().mockResolvedValue([]) },
    reservation: { findMany: jest.fn().mockResolvedValue([]) },
    folio: { findMany: jest.fn().mockResolvedValue([]) },
    cashierShift: { findMany: jest.fn().mockResolvedValue([]) },
    nightAuditValidationItem: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    nightAuditRun: { findFirst: jest.fn().mockResolvedValue(null) },
    channelConflict: { findMany: jest.fn().mockResolvedValue([]) },
    ...overrides,
  } as any;
}

function buildMockBusinessDateService() {
  return {
    getBusinessDate: jest.fn(),
    getStrategy: jest.fn().mockResolvedValue(DEFAULT_STRATEGY),
  } as any;
}

describe('NightAuditValidationService', () => {
  let service: NightAuditValidationService;
  let prisma: ReturnType<typeof buildMockPrisma>;
  let bdService: ReturnType<typeof buildMockBusinessDateService>;

  const PROP = 'prop-1';
  const BD = new Date('2026-03-17');

  beforeEach(() => {
    prisma = buildMockPrisma();
    bdService = buildMockBusinessDateService();
    service = new NightAuditValidationService(prisma, bdService);
  });

  // ── runPreCheck ────────────────────────────────────────────

  describe('runPreCheck', () => {
    it('should return canProceed=true when no issues', async () => {
      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      expect(result.canProceed).toBe(true);
      expect(result.totalBlocking).toBe(0);
      expect(result.totalWarning).toBe(0);
      expect(result.totalInfo).toBe(0);
    });

    it('should detect overdue checkouts as warnings', async () => {
      prisma.reservation.findMany.mockImplementation(async (args: any) => {
        if (args.where.status === 'checked_in' && args.where.departureDate) {
          return [
            { id: 'r-1', confirmationNumber: 'CN001', departureDate: new Date('2026-03-16') },
          ];
        }
        return [];
      });

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      expect(result.totalWarning).toBeGreaterThanOrEqual(1);
      const depWarning = result.warningItems.find((w) => w.category === 'departure_not_checked_out');
      expect(depWarning).toBeDefined();
      expect(depWarning!.entityId).toBe('r-1');
    });

    it('should detect pending arrivals as info', async () => {
      prisma.reservation.findMany.mockImplementation(async (args: any) => {
        if (args.where.status === 'confirmed' && args.where.arrivalDate) {
          return [
            { id: 'r-2', confirmationNumber: 'CN002', arrivalDate: new Date('2026-03-17') },
          ];
        }
        return [];
      });

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      const infoItem = result.infoItems.find((i) => i.category === 'pending_arrival');
      expect(infoItem).toBeDefined();
    });

    it('should detect unassigned rooms as blocking when strategy requires it', async () => {
      const strategyWithRoomReq = { ...DEFAULT_STRATEGY, requireRoomAssignment: true };
      prisma.reservationRoom.findMany.mockResolvedValue([
        { id: 'rr-1', reservationId: 'r-1' },
      ]);

      const result = await service.runPreCheck(PROP, BD, strategyWithRoomReq);
      expect(result.totalBlocking).toBeGreaterThanOrEqual(1);
      expect(result.canProceed).toBe(false);
      const blockItem = result.blockingItems.find((b) => b.category === 'unassigned_room');
      expect(blockItem).toBeDefined();
    });

    it('should NOT check unassigned rooms when strategy does not require it', async () => {
      prisma.reservationRoom.findMany.mockResolvedValue([
        { id: 'rr-1', reservationId: 'r-1' },
      ]);

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      const blockItem = result.blockingItems.find((b) => b.category === 'unassigned_room');
      expect(blockItem).toBeUndefined();
    });

    it('should detect open cashier shifts as warnings', async () => {
      prisma.cashierShift.findMany.mockResolvedValue([
        { id: 'cs-1', userId: 'u-1' },
      ]);

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      const shiftWarning = result.warningItems.find((w) => w.category === 'open_cashier_shift');
      expect(shiftWarning).toBeDefined();
    });

    it('should detect open folio balances as info', async () => {
      // Mock the second folio.findMany call (open balances)
      prisma.folio.findMany.mockImplementation(async (args: any) => {
        if (args.where.balance && args.where.reservation?.status === 'checked_in') {
          return [{ id: 'f-1', balance: 150, reservationId: 'r-1' }];
        }
        return [];
      });

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      const balanceInfo = result.infoItems.find((i) => i.category === 'open_balance');
      expect(balanceInfo).toBeDefined();
    });

    it('should detect duplicate completed run as blocking', async () => {
      prisma.nightAuditRun.findFirst.mockResolvedValue({ id: 'run-prev' });

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      expect(result.totalBlocking).toBeGreaterThanOrEqual(1);
      expect(result.canProceed).toBe(false);
      const dupItem = result.blockingItems.find((b) => b.category === 'duplicate_run');
      expect(dupItem).toBeDefined();
    });

    it('should detect channel conflicts when strategy blocks on them', async () => {
      const strategyWithConflicts = { ...DEFAULT_STRATEGY, blockOnUnresolvedConflicts: true };
      prisma.channelConflict.findMany.mockResolvedValue([
        { id: 'cc-1', conflictType: 'RATE_MISMATCH', externalBookingId: 'EXT-1' },
      ]);

      const result = await service.runPreCheck(PROP, BD, strategyWithConflicts);
      const conflictItem = result.blockingItems.find((b) => b.category === 'unresolved_channel_conflict');
      expect(conflictItem).toBeDefined();
    });

    it('should handle channel conflict model not existing gracefully', async () => {
      const strategyWithConflicts = { ...DEFAULT_STRATEGY, blockOnUnresolvedConflicts: true };
      prisma.channelConflict.findMany.mockRejectedValue(new Error('Model not found'));

      const result = await service.runPreCheck(PROP, BD, strategyWithConflicts);
      // Should not throw, just skip
      expect(result).toBeDefined();
    });

    it('should detect folio anomalies as warnings', async () => {
      prisma.folio.findMany.mockImplementation(async (args: any) => {
        if (args.where.OR) {
          return [{ id: 'f-void', status: 'void', balance: 100, reservationId: 'r-1' }];
        }
        return [];
      });

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      const anomaly = result.warningItems.find((w) => w.category === 'folio_anomaly');
      expect(anomaly).toBeDefined();
    });

    it('should detect checked-in reservations with no stay record', async () => {
      prisma.reservation.findMany.mockImplementation(async (args: any) => {
        if (args.where.stayRecord === null) {
          return [{ id: 'r-nostay', confirmationNumber: 'CN-NS' }];
        }
        return [];
      });

      const result = await service.runPreCheck(PROP, BD, DEFAULT_STRATEGY);
      const inconsistent = result.warningItems.find(
        (w) => w.category === 'inconsistent_reservation_status',
      );
      expect(inconsistent).toBeDefined();
    });
  });

  // ── persistValidationItems ─────────────────────────────────

  describe('persistValidationItems', () => {
    it('should persist items to DB', async () => {
      await service.persistValidationItems('run-1', [
        {
          id: '',
          severity: 'warning',
          category: 'open_cashier_shift',
          entityType: 'cashier_shift',
          entityId: 'cs-1',
          message: 'Shift open',
          status: 'open',
        },
      ]);
      expect(prisma.nightAuditValidationItem.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            runId: 'run-1',
            severity: 'warning',
            category: 'open_cashier_shift',
          }),
        ],
      });
    });

    it('should skip if no items', async () => {
      await service.persistValidationItems('run-1', []);
      expect(prisma.nightAuditValidationItem.createMany).not.toHaveBeenCalled();
    });
  });

  // ── acknowledgeItem ────────────────────────────────────────

  describe('acknowledgeItem', () => {
    it('should acknowledge an open item', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'open',
      });
      prisma.nightAuditValidationItem.update.mockResolvedValue({ id: 'vi-1', status: 'acknowledged' });

      const result = await service.acknowledgeItem('vi-1', 'user-1', 'Noted');
      expect(result.status).toBe('acknowledged');
    });

    it('should throw if item not found', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue(null);
      await expect(service.acknowledgeItem('vi-x', 'user-1')).rejects.toThrow('Validation item not found');
    });

    it('should throw if item is not open', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'acknowledged',
      });
      await expect(service.acknowledgeItem('vi-1', 'user-1')).rejects.toThrow('not in open status');
    });
  });

  // ── overrideItem ───────────────────────────────────────────

  describe('overrideItem', () => {
    it('should override an open item', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'open',
      });
      prisma.nightAuditValidationItem.update.mockResolvedValue({ id: 'vi-1', status: 'overridden' });

      const result = await service.overrideItem('vi-1', 'user-1', 'Override reason');
      expect(result.status).toBe('overridden');
    });

    it('should override an acknowledged item', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'acknowledged',
      });
      prisma.nightAuditValidationItem.update.mockResolvedValue({ id: 'vi-1', status: 'overridden' });

      const result = await service.overrideItem('vi-1', 'user-1', 'Override reason');
      expect(result.status).toBe('overridden');
    });

    it('should throw if item is auto_resolved', async () => {
      prisma.nightAuditValidationItem.findUnique.mockResolvedValue({
        id: 'vi-1',
        status: 'auto_resolved',
      });
      await expect(service.overrideItem('vi-1', 'user-1', 'reason')).rejects.toThrow('cannot be overridden');
    });
  });
});
