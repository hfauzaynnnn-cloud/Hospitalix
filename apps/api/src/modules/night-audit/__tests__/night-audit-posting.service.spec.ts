import { NightAuditPostingService } from '../night-audit-posting.service';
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
  const p = {
    reservation: { findMany: jest.fn().mockResolvedValue([]) },
    folio: { findFirst: jest.fn() },
    folioPosting: { findFirst: jest.fn().mockResolvedValue(null) },
    nightAuditPostingLink: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'link-1' }),
    },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { updateMany: jest.fn() },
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

function buildMockFolios() {
  return {
    postToFolio: jest.fn().mockResolvedValue({ id: 'posting-1' }),
  } as any;
}

describe('NightAuditPostingService', () => {
  let service: NightAuditPostingService;
  let prisma: ReturnType<typeof buildMockPrisma>;
  let folios: ReturnType<typeof buildMockFolios>;

  const PROP = 'prop-1';
  const BD = new Date('2026-03-17');
  const RUN_ID = 'run-1';

  beforeEach(() => {
    prisma = buildMockPrisma();
    folios = buildMockFolios();
    service = new NightAuditPostingService(prisma, folios);
  });

  // ── postNightlyCharges ─────────────────────────────────────

  describe('postNightlyCharges', () => {
    it('should return empty summary when no checked-in reservations', async () => {
      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });
      expect(result.roomPostings).toBe(0);
      expect(result.totalCharges).toBe(0);
      expect(result.reservationsProcessed).toBe(0);
    });

    it('should post room charges for checked-in reservation', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [
            {
              id: 'rr-1',
              dailyRates: [{ rateAmount: 150.00 }],
            },
          ],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.roomPostings).toBe(1);
      expect(result.totalRoomRevenue).toBe(150);
      expect(result.reservationsProcessed).toBe(1);
      expect(folios.postToFolio).toHaveBeenCalledWith(
        expect.objectContaining({
          folioId: 'f-1',
          dto: expect.objectContaining({ code: 'ROOM_RATE', amount: 150 }),
        }),
      );
    });

    it('should skip reservation with no open folio', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 100 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue(null);

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.reservationsSkipped).toBe(1);
      expect(result.roomPostings).toBe(0);
    });

    it('should skip same-day departure reservations', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: BD, // same as business date
          rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 100 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      // Filtered out by getEligibleReservations
      expect(result.reservationsProcessed).toBe(0);
    });

    it('should handle zero-rate stays', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 0 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.roomPostings).toBe(1);
      expect(result.totalRoomRevenue).toBe(0);
      expect(folios.postToFolio).toHaveBeenCalledWith(
        expect.objectContaining({
          dto: expect.objectContaining({ amount: 0 }),
        }),
      );
    });

    it('should skip room with no daily rate', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [{ id: 'rr-1', dailyRates: [] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.roomPostings).toBe(0);
      expect(result.reservationsProcessed).toBe(1);
    });

    it('should handle multiple rooms per reservation', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [
            { id: 'rr-1', dailyRates: [{ rateAmount: 100 }] },
            { id: 'rr-2', dailyRates: [{ rateAmount: 200 }] },
          ],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.roomPostings).toBe(2);
      expect(result.totalRoomRevenue).toBe(300);
    });

    it('should be idempotent — skip if posting already exists for room', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 100 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });
      prisma.folioPosting.findFirst.mockResolvedValue({ id: 'existing-posting' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.roomPostings).toBe(0);
      expect(folios.postToFolio).not.toHaveBeenCalled();
    });

    it('should be idempotent — skip if posting links already exist for run', async () => {
      prisma.nightAuditPostingLink.findMany.mockResolvedValue([{ id: 'existing-link' }]);

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result.roomPostings).toBe(0);
    });

    it('should not post room charges when strategy disables it', async () => {
      const noRoomStrategy = { ...DEFAULT_STRATEGY, autoPostRoomCharges: false };
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 100 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      const result = await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: noRoomStrategy,
      });

      expect(result.roomPostings).toBe(0);
      expect(folios.postToFolio).not.toHaveBeenCalled();
    });

    it('should create posting link for each posted charge', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-1',
          departureDate: new Date('2026-03-19'),
          rooms: [{ id: 'rr-1', dailyRates: [{ rateAmount: 150 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-1' });

      await service.postNightlyCharges({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(prisma.nightAuditPostingLink.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          runId: RUN_ID,
          reservationId: 'r-1',
          folioId: 'f-1',
          postingType: 'room_revenue',
          amount: 150,
        }),
      });
    });
  });

  // ── processNoShows ─────────────────────────────────────────

  describe('processNoShows', () => {
    it('should return 0 when no no-show candidates', async () => {
      const result = await service.processNoShows({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });
      expect(result).toBe(0);
    });

    it('should mark confirmed arrivals as no-show', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-ns',
          rooms: [{ id: 'rr-ns', dailyRates: [{ rateAmount: 120 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-ns' });

      const result = await service.processNoShows({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(result).toBe(1);
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('should skip no-show fee when strategy disables it', async () => {
      const noFeeStrategy = { ...DEFAULT_STRATEGY, postNoShowFee: false };

      const result = await service.processNoShows({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: noFeeStrategy,
      });

      expect(result).toBe(0);
    });

    it('should post no-show fee to folio', async () => {
      prisma.reservation.findMany.mockResolvedValue([
        {
          id: 'r-ns',
          rooms: [{ id: 'rr-ns', dailyRates: [{ rateAmount: 200 }] }],
        },
      ]);
      prisma.folio.findFirst.mockResolvedValue({ id: 'f-ns' });

      await service.processNoShows({
        propertyId: PROP,
        businessDate: BD,
        runId: RUN_ID,
        strategy: DEFAULT_STRATEGY,
      });

      expect(folios.postToFolio).toHaveBeenCalledWith(
        expect.objectContaining({
          folioId: 'f-ns',
          dto: expect.objectContaining({ code: 'NO_SHOW_FEE', amount: 200 }),
        }),
      );
    });
  });

  // ── getPostingLinks ────────────────────────────────────────

  describe('getPostingLinks', () => {
    it('should return posting links for a run', async () => {
      prisma.nightAuditPostingLink.findMany.mockResolvedValue([
        { id: 'link-1', runId: RUN_ID },
      ]);

      const result = await service.getPostingLinks(RUN_ID);
      expect(result).toHaveLength(1);
    });
  });
});
