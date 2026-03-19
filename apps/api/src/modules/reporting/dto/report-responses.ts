// ── Daily Summary ──────────────────────────────────────────
export interface DailySummaryReport {
  propertyId: string;
  date: string;
  totalRoomRevenue: number;
  totalPayments: number;
  totalRefunds: number;
  totalCharges: number;
  netRevenue: number;
  roomNightsSold: number;
  averageDailyRate: number;
  occupancyPct: number;
  revPar: number;
  totalPhysicalRooms: number;
  arrivals: number;
  departures: number;
  inHouse: number;
  cancellations: number;
  noShows: number;
}

// ── Occupancy ──────────────────────────────────────────────
export interface OccupancyReportRow {
  date: string;
  totalPhysicalRooms: number;
  roomsSold: number;
  occupancyPct: number;
}

export interface OccupancyReport {
  propertyId: string;
  startDate: string;
  endDate: string;
  rows: OccupancyReportRow[];
  averageOccupancyPct: number;
}

// ── Revenue ────────────────────────────────────────────────
export interface RevenueReportRow {
  date: string;
  roomRevenue: number;
  charges: number;
  payments: number;
  refunds: number;
  netRevenue: number;
}

export interface RevenueReport {
  propertyId: string;
  startDate: string;
  endDate: string;
  rows: RevenueReportRow[];
  totals: {
    roomRevenue: number;
    charges: number;
    payments: number;
    refunds: number;
    netRevenue: number;
  };
}

// ── ADR / RevPAR ───────────────────────────────────────────
export interface AdrRevparRow {
  date: string;
  roomRevenue: number;
  roomsSold: number;
  totalPhysicalRooms: number;
  adr: number;
  revPar: number;
}

export interface AdrRevparReport {
  propertyId: string;
  startDate: string;
  endDate: string;
  rows: AdrRevparRow[];
  averageAdr: number;
  averageRevPar: number;
}

// ── Arrivals / Departures ──────────────────────────────────
export interface ArrivalsDeparturesReport {
  propertyId: string;
  date: string;
  arrivals: ArrivalDepartureEntry[];
  departures: ArrivalDepartureEntry[];
  arrivalsCount: number;
  departuresCount: number;
  inHouseCount: number;
}

export interface ArrivalDepartureEntry {
  reservationId: string;
  confirmationNumber: string;
  guestName: string;
  roomType: string;
  status: string;
  source: string;
  nights: number;
}

// ── Open Balances ──────────────────────────────────────────
export interface OpenBalanceEntry {
  folioId: string;
  reservationId: string | null;
  confirmationNumber: string | null;
  guestName: string | null;
  balance: number;
  status: string;
  createdAt: string;
}

export interface OpenBalancesReport {
  propertyId: string;
  entries: OpenBalanceEntry[];
  totalOpenBalance: number;
  count: number;
}

// ── Channel Production ─────────────────────────────────────
export interface ChannelProductionRow {
  source: string;
  channelCode: string | null;
  reservationsCount: number;
  roomNights: number;
  totalRevenue: number;
  averageRevenue: number;
}

export interface ChannelProductionReport {
  propertyId: string;
  startDate: string;
  endDate: string;
  rows: ChannelProductionRow[];
  totalReservations: number;
  totalRoomNights: number;
  totalRevenue: number;
}

// ── Cashier Summary ────────────────────────────────────────
export interface CashierShiftEntry {
  shiftId: string;
  userId: string;
  openedAt: string;
  closedAt: string | null;
  eventsCount: number;
  totalAmount: number;
}

export interface CashierSummaryReport {
  propertyId: string;
  startDate: string;
  endDate: string;
  shifts: CashierShiftEntry[];
  totalShifts: number;
  openShifts: number;
  closedShifts: number;
  grandTotal: number;
}

// ── Night Audit Summary ────────────────────────────────────
export interface NightAuditSummaryEntry {
  runId: string;
  businessDate: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  roomPostings: number;
  taxPostings: number;
  noShowsMarked: number;
  totalCharges: number;
  warningsCount: number;
}

export interface NightAuditSummaryReport {
  propertyId: string;
  startDate: string;
  endDate: string;
  runs: NightAuditSummaryEntry[];
  totalRuns: number;
  completedRuns: number;
  failedRuns: number;
  totalChargesSum: number;
}
