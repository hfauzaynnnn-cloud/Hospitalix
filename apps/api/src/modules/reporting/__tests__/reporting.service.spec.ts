import { ReportingService } from '../reporting.service';

const PROP = 'prop-1';
const DATE = '2026-03-19';
const START = '2026-03-17';
const END = '2026-03-19';

function buildPrisma() {
  return {
    room: { count: jest.fn() },
    reservation: { findMany: jest.fn(), count: jest.fn() },
    reservationRoom: { findMany: jest.fn(), count: jest.fn() },
    reservationDailyRate: { findMany: jest.fn() },
    reservationStatusHistory: { count: jest.fn() },
    folioPosting: { findMany: jest.fn() },
    folio: { findMany: jest.fn() },
    cashierShift: { findMany: jest.fn() },
    nightAuditRun: { findMany: jest.fn() },
  } as any;
}

function buildAudit() {
  return { recordEvent: jest.fn() } as any;
}

function makeService(prisma: any, audit: any) {
  return new ReportingService(prisma, audit);
}

// ═══════════════════════════════════════════════════════════
// 1. DAILY SUMMARY
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getDailySummary', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let audit: ReturnType<typeof buildAudit>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    audit = buildAudit();
    svc = makeService(prisma, audit);
  });

  it('returns zeroes when property is empty', async () => {
    prisma.room.count.mockResolvedValue(0);
    prisma.reservationRoom.findMany.mockResolvedValue([]);
    prisma.folioPosting.findMany.mockResolvedValue([]);
    prisma.reservation.count.mockResolvedValue(0);
    prisma.reservationStatusHistory.count.mockResolvedValue(0);

    const r = await svc.getDailySummary({ propertyId: PROP, date: DATE });

    expect(r.propertyId).toBe(PROP);
    expect(r.date).toBe(DATE);
    expect(r.totalRoomRevenue).toBe(0);
    expect(r.roomNightsSold).toBe(0);
    expect(r.averageDailyRate).toBe(0);
    expect(r.occupancyPct).toBe(0);
    expect(r.revPar).toBe(0);
  });

  it('computes revenue and KPIs from occupied rooms', async () => {
    prisma.room.count.mockResolvedValue(10);
    prisma.reservationRoom.findMany.mockResolvedValue([
      { id: 'rr-1', dailyRates: [{ rateAmount: 150 }] },
      { id: 'rr-2', dailyRates: [{ rateAmount: 200 }] },
    ]);
    prisma.folioPosting.findMany.mockResolvedValue([
      { type: 'charge', amount: 350, isVoid: false },
      { type: 'payment', amount: 100, isVoid: false },
    ]);
    prisma.reservation.count.mockResolvedValue(3);
    prisma.reservationStatusHistory.count.mockResolvedValue(1);

    const r = await svc.getDailySummary({ propertyId: PROP, date: DATE });

    expect(r.totalRoomRevenue).toBe(350);
    expect(r.roomNightsSold).toBe(2);
    expect(r.averageDailyRate).toBe(175); // 350/2
    expect(r.occupancyPct).toBe(20); // 2/10 * 100
    expect(r.revPar).toBe(35); // 350/10
    expect(r.totalCharges).toBe(350);
    expect(r.totalPayments).toBe(100);
  });

  it('records audit event when actorUserId is provided', async () => {
    prisma.room.count.mockResolvedValue(0);
    prisma.reservationRoom.findMany.mockResolvedValue([]);
    prisma.folioPosting.findMany.mockResolvedValue([]);
    prisma.reservation.count.mockResolvedValue(0);
    prisma.reservationStatusHistory.count.mockResolvedValue(0);

    await svc.getDailySummary({ propertyId: PROP, date: DATE, actorUserId: 'user-1' });

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-1',
        action: 'REPORT_DAILY_SUMMARY_VIEWED',
      }),
    );
  });

  it('does NOT audit when actorUserId is absent', async () => {
    prisma.room.count.mockResolvedValue(0);
    prisma.reservationRoom.findMany.mockResolvedValue([]);
    prisma.folioPosting.findMany.mockResolvedValue([]);
    prisma.reservation.count.mockResolvedValue(0);
    prisma.reservationStatusHistory.count.mockResolvedValue(0);

    await svc.getDailySummary({ propertyId: PROP, date: DATE });

    expect(audit.recordEvent).not.toHaveBeenCalled();
  });

  it('handles refunds in net revenue calc', async () => {
    prisma.room.count.mockResolvedValue(5);
    prisma.reservationRoom.findMany.mockResolvedValue([]);
    prisma.folioPosting.findMany.mockResolvedValue([
      { type: 'charge', amount: 500, isVoid: false },
      { type: 'payment', amount: 300, isVoid: false },
      { type: 'refund', amount: 50, isVoid: false },
    ]);
    prisma.reservation.count.mockResolvedValue(0);
    prisma.reservationStatusHistory.count.mockResolvedValue(0);

    const r = await svc.getDailySummary({ propertyId: PROP, date: DATE });

    // netRevenue = charges - payments - refunds = 500 - 300 - 50 = 150
    expect(r.netRevenue).toBe(150);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. OCCUPANCY REPORT
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getOccupancyReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('returns rows for each date in range', async () => {
    prisma.room.count.mockResolvedValue(10);
    prisma.reservationRoom.count.mockResolvedValue(5);

    const r = await svc.getOccupancyReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.rows).toHaveLength(3); // 17, 18, 19
    expect(r.rows[0].date).toBe('2026-03-17');
    expect(r.rows[2].date).toBe('2026-03-19');
    expect(r.rows[0].roomsSold).toBe(5);
    expect(r.rows[0].occupancyPct).toBe(50); // 5/10*100
  });

  it('computes average occupancy across rows', async () => {
    prisma.room.count.mockResolvedValue(10);
    // Return different values for sequential calls
    prisma.reservationRoom.count
      .mockResolvedValueOnce(3) // 30%
      .mockResolvedValueOnce(5) // 50%
      .mockResolvedValueOnce(7); // 70%

    const r = await svc.getOccupancyReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    // avg = (30+50+70)/3 = 50
    expect(r.averageOccupancyPct).toBe(50);
  });

  it('returns 0% occupancy if no physical rooms', async () => {
    prisma.room.count.mockResolvedValue(0);
    prisma.reservationRoom.count.mockResolvedValue(0);

    const r = await svc.getOccupancyReport({
      propertyId: PROP,
      startDate: DATE,
      endDate: DATE,
    });

    expect(r.rows[0].occupancyPct).toBe(0);
    expect(r.averageOccupancyPct).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. REVENUE REPORT
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getRevenueReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('returns daily rows with totals', async () => {
    prisma.reservationDailyRate.findMany.mockResolvedValue([
      { rateAmount: 100 },
      { rateAmount: 200 },
    ]);
    prisma.folioPosting.findMany.mockResolvedValue([
      { type: 'charge', amount: 300, isVoid: false },
      { type: 'payment', amount: 100, isVoid: false },
    ]);

    const r = await svc.getRevenueReport({
      propertyId: PROP,
      startDate: DATE,
      endDate: DATE,
    });

    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].roomRevenue).toBe(300);
    expect(r.rows[0].charges).toBe(300);
    expect(r.rows[0].payments).toBe(100);
    expect(r.totals.roomRevenue).toBe(300);
    expect(r.totals.netRevenue).toBe(200); // 300-100
  });

  it('accumulates totals across multiple days', async () => {
    prisma.reservationDailyRate.findMany.mockResolvedValue([{ rateAmount: 50 }]);
    prisma.folioPosting.findMany.mockResolvedValue([
      { type: 'charge', amount: 50, isVoid: false },
    ]);

    const r = await svc.getRevenueReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.rows).toHaveLength(3);
    expect(r.totals.roomRevenue).toBe(150); // 50*3
    expect(r.totals.charges).toBe(150);
  });

  it('handles empty data', async () => {
    prisma.reservationDailyRate.findMany.mockResolvedValue([]);
    prisma.folioPosting.findMany.mockResolvedValue([]);

    const r = await svc.getRevenueReport({
      propertyId: PROP,
      startDate: DATE,
      endDate: DATE,
    });

    expect(r.rows[0].roomRevenue).toBe(0);
    expect(r.totals.netRevenue).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. ADR / RevPAR REPORT
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getAdrRevparReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('computes ADR and RevPAR for each date', async () => {
    prisma.room.count.mockResolvedValue(10);
    prisma.reservationDailyRate.findMany.mockResolvedValue([
      { rateAmount: 200 },
      { rateAmount: 300 },
    ]);
    prisma.reservationRoom.count.mockResolvedValue(5);

    const r = await svc.getAdrRevparReport({
      propertyId: PROP,
      startDate: DATE,
      endDate: DATE,
    });

    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].roomRevenue).toBe(500);
    expect(r.rows[0].adr).toBe(100); // 500/5
    expect(r.rows[0].revPar).toBe(50); // 500/10
  });

  it('returns 0 ADR when no rooms sold', async () => {
    prisma.room.count.mockResolvedValue(10);
    prisma.reservationDailyRate.findMany.mockResolvedValue([]);
    prisma.reservationRoom.count.mockResolvedValue(0);

    const r = await svc.getAdrRevparReport({
      propertyId: PROP,
      startDate: DATE,
      endDate: DATE,
    });

    expect(r.rows[0].adr).toBe(0);
    expect(r.rows[0].revPar).toBe(0);
    expect(r.averageAdr).toBe(0);
    expect(r.averageRevPar).toBe(0);
  });

  it('computes period averages', async () => {
    prisma.room.count.mockResolvedValue(10);
    prisma.reservationDailyRate.findMany
      .mockResolvedValueOnce([{ rateAmount: 100 }])
      .mockResolvedValueOnce([{ rateAmount: 200 }]);
    prisma.reservationRoom.count
      .mockResolvedValueOnce(2) // day 1: ADR = 100/2 = 50
      .mockResolvedValueOnce(4); // day 2: ADR = 200/4 = 50

    const r = await svc.getAdrRevparReport({
      propertyId: PROP,
      startDate: '2026-03-18',
      endDate: '2026-03-19',
    });

    expect(r.rows).toHaveLength(2);
    expect(r.averageAdr).toBe(50);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. ARRIVALS / DEPARTURES
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getArrivalsDeparturesReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('maps arrivals and departures with guest info', async () => {
    prisma.reservation.findMany
      .mockResolvedValueOnce([
        {
          id: 'res-1',
          confirmationNumber: 'C001',
          arrivalDate: new Date('2026-03-19'),
          departureDate: new Date('2026-03-21'),
          status: 'confirmed',
          source: 'direct',
          guestProfile: { firstName: 'John', lastName: 'Doe' },
          rooms: [{ roomType: { name: 'Deluxe' } }],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'res-2',
          confirmationNumber: 'C002',
          arrivalDate: new Date('2026-03-17'),
          departureDate: new Date('2026-03-19'),
          status: 'checked_in',
          source: 'ota',
          guestProfile: { firstName: 'Jane', lastName: 'Smith' },
          rooms: [{ roomType: { name: 'Standard' } }],
        },
      ]);
    prisma.reservation.count.mockResolvedValue(4);

    const r = await svc.getArrivalsDeparturesReport({ propertyId: PROP, date: DATE });

    expect(r.arrivalsCount).toBe(1);
    expect(r.departuresCount).toBe(1);
    expect(r.inHouseCount).toBe(4);
    expect(r.arrivals[0].guestName).toBe('John Doe');
    expect(r.arrivals[0].nights).toBe(2);
    expect(r.departures[0].source).toBe('ota');
  });

  it('handles empty arrivals and departures', async () => {
    prisma.reservation.findMany.mockResolvedValue([]);
    prisma.reservation.count.mockResolvedValue(0);

    const r = await svc.getArrivalsDeparturesReport({ propertyId: PROP, date: DATE });

    expect(r.arrivalsCount).toBe(0);
    expect(r.departuresCount).toBe(0);
    expect(r.inHouseCount).toBe(0);
  });

  it('handles missing guest profile gracefully', async () => {
    prisma.reservation.findMany
      .mockResolvedValueOnce([
        {
          id: 'res-x',
          confirmationNumber: 'C999',
          arrivalDate: new Date('2026-03-19'),
          departureDate: new Date('2026-03-20'),
          status: 'confirmed',
          source: 'walk_in',
          guestProfile: null,
          rooms: [],
        },
      ])
      .mockResolvedValueOnce([]);
    prisma.reservation.count.mockResolvedValue(0);

    const r = await svc.getArrivalsDeparturesReport({ propertyId: PROP, date: DATE });

    expect(r.arrivals[0].guestName).toBe('N/A');
    expect(r.arrivals[0].roomType).toBe('N/A');
  });
});

// ═══════════════════════════════════════════════════════════
// 6. OPEN BALANCES
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getOpenBalancesReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('lists folios with non-zero open balance', async () => {
    prisma.folio.findMany.mockResolvedValue([
      {
        id: 'f-1',
        reservationId: 'res-1',
        balance: 250.5,
        status: 'open',
        createdAt: new Date('2026-03-15'),
        reservation: {
          confirmationNumber: 'C001',
          guestProfile: { firstName: 'John', lastName: 'Doe' },
        },
      },
      {
        id: 'f-2',
        reservationId: null,
        balance: 100,
        status: 'open',
        createdAt: new Date('2026-03-18'),
        reservation: null,
      },
    ]);

    const r = await svc.getOpenBalancesReport({ propertyId: PROP });

    expect(r.count).toBe(2);
    expect(r.entries[0].guestName).toBe('John Doe');
    expect(r.entries[1].guestName).toBeNull();
    expect(r.totalOpenBalance).toBe(350.5);
  });

  it('returns empty when no open balances', async () => {
    prisma.folio.findMany.mockResolvedValue([]);

    const r = await svc.getOpenBalancesReport({ propertyId: PROP });

    expect(r.count).toBe(0);
    expect(r.totalOpenBalance).toBe(0);
    expect(r.entries).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════
// 7. CHANNEL / SOURCE PRODUCTION
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getChannelProductionReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('groups reservations by source with totals', async () => {
    prisma.reservation.findMany.mockResolvedValue([
      {
        id: 'r1',
        source: 'direct',
        arrivalDate: new Date('2026-03-17'),
        departureDate: new Date('2026-03-19'),
        rooms: [{ totalAmount: 400 }],
      },
      {
        id: 'r2',
        source: 'ota',
        arrivalDate: new Date('2026-03-17'),
        departureDate: new Date('2026-03-20'),
        rooms: [{ totalAmount: 600 }],
      },
      {
        id: 'r3',
        source: 'direct',
        arrivalDate: new Date('2026-03-18'),
        departureDate: new Date('2026-03-19'),
        rooms: [{ totalAmount: 100 }],
      },
    ]);

    const r = await svc.getChannelProductionReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.totalReservations).toBe(3);
    expect(r.rows).toHaveLength(2);

    // Sorted by revenue desc: ota(600), direct(500)
    const otaRow = r.rows.find((row) => row.source === 'ota');
    expect(otaRow).toBeDefined();
    expect(otaRow!.totalRevenue).toBe(600);
    expect(otaRow!.roomNights).toBe(3);

    const directRow = r.rows.find((row) => row.source === 'direct');
    expect(directRow!.reservationsCount).toBe(2);
    expect(directRow!.totalRevenue).toBe(500);

    expect(r.totalRevenue).toBe(1100);
  });

  it('returns empty when no reservations', async () => {
    prisma.reservation.findMany.mockResolvedValue([]);

    const r = await svc.getChannelProductionReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.rows).toHaveLength(0);
    expect(r.totalReservations).toBe(0);
    expect(r.totalRevenue).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 8. CASHIER SUMMARY
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getCashierSummaryReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('returns shift entries with event totals', async () => {
    prisma.cashierShift.findMany.mockResolvedValue([
      {
        id: 'sh-1',
        userId: 'u-1',
        openedAt: new Date('2026-03-17T08:00:00Z'),
        closedAt: new Date('2026-03-17T16:00:00Z'),
        events: [
          { amount: 100 },
          { amount: 200 },
        ],
      },
      {
        id: 'sh-2',
        userId: 'u-2',
        openedAt: new Date('2026-03-18T08:00:00Z'),
        closedAt: null,
        events: [{ amount: 50 }],
      },
    ]);

    const r = await svc.getCashierSummaryReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.totalShifts).toBe(2);
    expect(r.openShifts).toBe(1);
    expect(r.closedShifts).toBe(1);
    expect(r.shifts[0].totalAmount).toBe(300);
    expect(r.shifts[0].eventsCount).toBe(2);
    expect(r.shifts[1].totalAmount).toBe(50);
    expect(r.grandTotal).toBe(350);
  });

  it('handles no shifts', async () => {
    prisma.cashierShift.findMany.mockResolvedValue([]);

    const r = await svc.getCashierSummaryReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.totalShifts).toBe(0);
    expect(r.grandTotal).toBe(0);
  });

  it('handles shifts with no events', async () => {
    prisma.cashierShift.findMany.mockResolvedValue([
      {
        id: 'sh-3',
        userId: 'u-3',
        openedAt: new Date('2026-03-17T08:00:00Z'),
        closedAt: new Date('2026-03-17T16:00:00Z'),
        events: [],
      },
    ]);

    const r = await svc.getCashierSummaryReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.shifts[0].eventsCount).toBe(0);
    expect(r.shifts[0].totalAmount).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 9. NIGHT AUDIT SUMMARY
// ═══════════════════════════════════════════════════════════
describe('ReportingService — getNightAuditSummaryReport', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let svc: ReportingService;

  beforeEach(() => {
    prisma = buildPrisma();
    svc = makeService(prisma, buildAudit());
  });

  it('returns run entries with aggregates', async () => {
    prisma.nightAuditRun.findMany.mockResolvedValue([
      {
        id: 'na-1',
        businessDate: new Date('2026-03-17'),
        status: 'completed',
        startedAt: new Date('2026-03-17T03:00:00Z'),
        finishedAt: new Date('2026-03-17T03:05:00Z'),
        roomPostings: 20,
        taxPostings: 20,
        noShowsMarked: 1,
        totalCharges: 3500,
        warnings: [{ id: 'w1' }, { id: 'w2' }],
      },
      {
        id: 'na-2',
        businessDate: new Date('2026-03-18'),
        status: 'failed',
        startedAt: new Date('2026-03-18T03:00:00Z'),
        finishedAt: null,
        roomPostings: 0,
        taxPostings: 0,
        noShowsMarked: 0,
        totalCharges: 0,
        warnings: [],
      },
    ]);

    const r = await svc.getNightAuditSummaryReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.totalRuns).toBe(2);
    expect(r.completedRuns).toBe(1);
    expect(r.failedRuns).toBe(1);
    expect(r.totalChargesSum).toBe(3500);
    expect(r.runs[0].warningsCount).toBe(2);
    expect(r.runs[0].businessDate).toBe('2026-03-17');
    expect(r.runs[1].finishedAt).toBeNull();
  });

  it('handles no audit runs', async () => {
    prisma.nightAuditRun.findMany.mockResolvedValue([]);

    const r = await svc.getNightAuditSummaryReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.totalRuns).toBe(0);
    expect(r.completedRuns).toBe(0);
    expect(r.failedRuns).toBe(0);
    expect(r.totalChargesSum).toBe(0);
    expect(r.runs).toEqual([]);
  });

  it('sums total charges across all runs', async () => {
    prisma.nightAuditRun.findMany.mockResolvedValue([
      {
        id: 'na-a',
        businessDate: new Date('2026-03-17'),
        status: 'completed',
        startedAt: new Date(),
        finishedAt: new Date(),
        roomPostings: 5,
        taxPostings: 5,
        noShowsMarked: 0,
        totalCharges: 1000,
        warnings: [],
      },
      {
        id: 'na-b',
        businessDate: new Date('2026-03-18'),
        status: 'completed',
        startedAt: new Date(),
        finishedAt: new Date(),
        roomPostings: 8,
        taxPostings: 8,
        noShowsMarked: 2,
        totalCharges: 2500.5,
        warnings: [{ id: 'w' }],
      },
    ]);

    const r = await svc.getNightAuditSummaryReport({
      propertyId: PROP,
      startDate: START,
      endDate: END,
    });

    expect(r.totalChargesSum).toBe(3500.5);
    expect(r.completedRuns).toBe(2);
  });
});
