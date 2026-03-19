import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  DailySummaryReport,
  OccupancyReport,
  OccupancyReportRow,
  RevenueReport,
  RevenueReportRow,
  AdrRevparReport,
  AdrRevparRow,
  ArrivalsDeparturesReport,
  ArrivalDepartureEntry,
  OpenBalancesReport,
  OpenBalanceEntry,
  ChannelProductionReport,
  ChannelProductionRow,
  CashierSummaryReport,
  CashierShiftEntry,
  NightAuditSummaryReport,
  NightAuditSummaryEntry,
} from './dto/report-responses';

@Injectable()
export class ReportingService {
  private readonly logger = new Logger(ReportingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── helpers ──────────────────────────────────────────────
  private toNum(v: unknown): number {
    return Number(v) || 0;
  }

  private datesToRange(startIso: string, endIso: string): Date[] {
    const dates: Date[] = [];
    const cur = new Date(startIso);
    const end = new Date(endIso);
    while (cur <= end) {
      dates.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return dates;
  }

  private isoDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  private async totalPhysicalRooms(propertyId: string): Promise<number> {
    return this.prisma.room.count({
      where: { propertyId, isActive: true },
    });
  }

  // ── 1. DAILY SUMMARY ────────────────────────────────────
  async getDailySummary(params: {
    propertyId: string;
    date: string;
    actorUserId?: string;
  }): Promise<DailySummaryReport> {
    const { propertyId, date } = params;
    const d = new Date(date);
    const totalRooms = await this.totalPhysicalRooms(propertyId);

    // Room nights sold: reservations occupying this date
    const occupying = await this.prisma.reservationRoom.findMany({
      where: {
        reservation: {
          propertyId,
          arrivalDate: { lte: d },
          departureDate: { gt: d },
          status: { in: ['confirmed', 'checked_in', 'checked_out'] },
        },
      },
      include: {
        dailyRates: { where: { date: d } },
      },
    });

    const roomNightsSold = occupying.length;
    let totalRoomRevenue = 0;
    for (const rr of occupying) {
      for (const dr of rr.dailyRates) {
        totalRoomRevenue += this.toNum(dr.rateAmount);
      }
    }

    // Postings on this business date
    const postings = await this.prisma.folioPosting.findMany({
      where: {
        businessDate: d,
        isVoid: false,
        folio: { propertyId },
      },
    });

    let totalCharges = 0;
    let totalPayments = 0;
    let totalRefunds = 0;
    for (const p of postings) {
      const amt = this.toNum(p.amount);
      if (p.type === 'charge') totalCharges += amt;
      else if (p.type === 'payment') totalPayments += amt;
      else if (p.type === 'refund') totalRefunds += amt;
    }
    const netRevenue = totalCharges - totalPayments - totalRefunds;

    // Arrivals
    const arrivals = await this.prisma.reservation.count({
      where: {
        propertyId,
        arrivalDate: d,
        status: { in: ['new', 'tentative', 'confirmed', 'checked_in'] },
      },
    });

    // Departures
    const departures = await this.prisma.reservation.count({
      where: {
        propertyId,
        departureDate: d,
        status: { in: ['checked_in', 'checked_out'] },
      },
    });

    // In-house
    const inHouse = await this.prisma.reservation.count({
      where: { propertyId, status: 'checked_in' },
    });

    // Cancellations on this date
    const cancellations = await this.prisma.reservationStatusHistory.count({
      where: {
        toStatus: 'cancelled',
        changedAt: {
          gte: d,
          lt: new Date(d.getTime() + 86400000),
        },
        reservation: { propertyId },
      },
    });

    // No-shows
    const noShows = await this.prisma.reservationStatusHistory.count({
      where: {
        toStatus: 'no_show',
        changedAt: {
          gte: d,
          lt: new Date(d.getTime() + 86400000),
        },
        reservation: { propertyId },
      },
    });

    const adr = roomNightsSold > 0 ? totalRoomRevenue / roomNightsSold : 0;
    const occupancyPct = totalRooms > 0 ? (roomNightsSold / totalRooms) * 100 : 0;
    const revPar = totalRooms > 0 ? totalRoomRevenue / totalRooms : 0;

    if (params.actorUserId) {
      await this.audit.recordEvent({
        actorId: params.actorUserId,
        propertyId,
        action: 'REPORT_DAILY_SUMMARY_VIEWED',
        entityType: 'report',
        entityId: propertyId,
        afterState: { date },
      });
    }

    return {
      propertyId,
      date,
      totalRoomRevenue: Math.round(totalRoomRevenue * 100) / 100,
      totalPayments: Math.round(totalPayments * 100) / 100,
      totalRefunds: Math.round(totalRefunds * 100) / 100,
      totalCharges: Math.round(totalCharges * 100) / 100,
      netRevenue: Math.round(netRevenue * 100) / 100,
      roomNightsSold,
      averageDailyRate: Math.round(adr * 100) / 100,
      occupancyPct: Math.round(occupancyPct * 100) / 100,
      revPar: Math.round(revPar * 100) / 100,
      totalPhysicalRooms: totalRooms,
      arrivals,
      departures,
      inHouse,
      cancellations,
      noShows,
    };
  }

  // ── 2. OCCUPANCY REPORT ─────────────────────────────────
  async getOccupancyReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<OccupancyReport> {
    const { propertyId, startDate, endDate } = params;
    const totalRooms = await this.totalPhysicalRooms(propertyId);
    const dates = this.datesToRange(startDate, endDate);

    const rows: OccupancyReportRow[] = [];
    for (const d of dates) {
      const roomsSold = await this.prisma.reservationRoom.count({
        where: {
          reservation: {
            propertyId,
            arrivalDate: { lte: d },
            departureDate: { gt: d },
            status: { in: ['confirmed', 'checked_in', 'checked_out'] },
          },
        },
      });

      const pct = totalRooms > 0 ? (roomsSold / totalRooms) * 100 : 0;
      rows.push({
        date: this.isoDate(d),
        totalPhysicalRooms: totalRooms,
        roomsSold,
        occupancyPct: Math.round(pct * 100) / 100,
      });
    }

    const avgOcc = rows.length > 0
      ? rows.reduce((s, r) => s + r.occupancyPct, 0) / rows.length
      : 0;

    return {
      propertyId,
      startDate,
      endDate,
      rows,
      averageOccupancyPct: Math.round(avgOcc * 100) / 100,
    };
  }

  // ── 3. REVENUE REPORT ───────────────────────────────────
  async getRevenueReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<RevenueReport> {
    const { propertyId, startDate, endDate } = params;
    const dates = this.datesToRange(startDate, endDate);

    const rows: RevenueReportRow[] = [];
    const totals = { roomRevenue: 0, charges: 0, payments: 0, refunds: 0, netRevenue: 0 };

    for (const d of dates) {
      // Room revenue from daily rates
      const dailyRates = await this.prisma.reservationDailyRate.findMany({
        where: {
          date: d,
          reservationRoom: {
            reservation: {
              propertyId,
              status: { in: ['confirmed', 'checked_in', 'checked_out'] },
            },
          },
        },
      });
      const roomRevenue = dailyRates.reduce((s, dr) => s + this.toNum(dr.rateAmount), 0);

      // Folio postings for this business date
      const postings = await this.prisma.folioPosting.findMany({
        where: {
          businessDate: d,
          isVoid: false,
          folio: { propertyId },
        },
      });

      let charges = 0;
      let payments = 0;
      let refunds = 0;
      for (const p of postings) {
        const amt = this.toNum(p.amount);
        if (p.type === 'charge') charges += amt;
        else if (p.type === 'payment') payments += amt;
        else if (p.type === 'refund') refunds += amt;
      }
      const netRevenue = charges - payments - refunds;

      const row: RevenueReportRow = {
        date: this.isoDate(d),
        roomRevenue: Math.round(roomRevenue * 100) / 100,
        charges: Math.round(charges * 100) / 100,
        payments: Math.round(payments * 100) / 100,
        refunds: Math.round(refunds * 100) / 100,
        netRevenue: Math.round(netRevenue * 100) / 100,
      };
      rows.push(row);

      totals.roomRevenue += roomRevenue;
      totals.charges += charges;
      totals.payments += payments;
      totals.refunds += refunds;
      totals.netRevenue += netRevenue;
    }

    return {
      propertyId,
      startDate,
      endDate,
      rows,
      totals: {
        roomRevenue: Math.round(totals.roomRevenue * 100) / 100,
        charges: Math.round(totals.charges * 100) / 100,
        payments: Math.round(totals.payments * 100) / 100,
        refunds: Math.round(totals.refunds * 100) / 100,
        netRevenue: Math.round(totals.netRevenue * 100) / 100,
      },
    };
  }

  // ── 4. ADR / RevPAR REPORT ──────────────────────────────
  async getAdrRevparReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<AdrRevparReport> {
    const { propertyId, startDate, endDate } = params;
    const totalRooms = await this.totalPhysicalRooms(propertyId);
    const dates = this.datesToRange(startDate, endDate);

    const rows: AdrRevparRow[] = [];

    for (const d of dates) {
      const dailyRates = await this.prisma.reservationDailyRate.findMany({
        where: {
          date: d,
          reservationRoom: {
            reservation: {
              propertyId,
              status: { in: ['confirmed', 'checked_in', 'checked_out'] },
            },
          },
        },
      });

      const roomRevenue = dailyRates.reduce((s, dr) => s + this.toNum(dr.rateAmount), 0);
      const roomsSold = await this.prisma.reservationRoom.count({
        where: {
          reservation: {
            propertyId,
            arrivalDate: { lte: d },
            departureDate: { gt: d },
            status: { in: ['confirmed', 'checked_in', 'checked_out'] },
          },
        },
      });

      const adr = roomsSold > 0 ? roomRevenue / roomsSold : 0;
      const revPar = totalRooms > 0 ? roomRevenue / totalRooms : 0;

      rows.push({
        date: this.isoDate(d),
        roomRevenue: Math.round(roomRevenue * 100) / 100,
        roomsSold,
        totalPhysicalRooms: totalRooms,
        adr: Math.round(adr * 100) / 100,
        revPar: Math.round(revPar * 100) / 100,
      });
    }

    const avgAdr = rows.length > 0
      ? rows.reduce((s, r) => s + r.adr, 0) / rows.length
      : 0;
    const avgRevPar = rows.length > 0
      ? rows.reduce((s, r) => s + r.revPar, 0) / rows.length
      : 0;

    return {
      propertyId,
      startDate,
      endDate,
      rows,
      averageAdr: Math.round(avgAdr * 100) / 100,
      averageRevPar: Math.round(avgRevPar * 100) / 100,
    };
  }

  // ── 5. ARRIVALS / DEPARTURES ────────────────────────────
  async getArrivalsDeparturesReport(params: {
    propertyId: string;
    date: string;
  }): Promise<ArrivalsDeparturesReport> {
    const { propertyId, date } = params;
    const d = new Date(date);

    const arrivalReservations = await this.prisma.reservation.findMany({
      where: {
        propertyId,
        arrivalDate: d,
        status: { in: ['new', 'tentative', 'confirmed', 'checked_in'] },
      },
      include: {
        guestProfile: true,
        rooms: { include: { roomType: true } },
      },
    });

    const departureReservations = await this.prisma.reservation.findMany({
      where: {
        propertyId,
        departureDate: d,
        status: { in: ['checked_in', 'checked_out'] },
      },
      include: {
        guestProfile: true,
        rooms: { include: { roomType: true } },
      },
    });

    const inHouseCount = await this.prisma.reservation.count({
      where: { propertyId, status: 'checked_in' },
    });

    const mapEntry = (r: any): ArrivalDepartureEntry => {
      const arrival = new Date(r.arrivalDate);
      const departure = new Date(r.departureDate);
      const nights = Math.max(1, Math.round((departure.getTime() - arrival.getTime()) / 86400000));
      return {
        reservationId: r.id,
        confirmationNumber: r.confirmationNumber,
        guestName: r.guestProfile
          ? `${r.guestProfile.firstName} ${r.guestProfile.lastName}`
          : 'N/A',
        roomType: r.rooms?.[0]?.roomType?.name ?? 'N/A',
        status: r.status,
        source: r.source,
        nights,
      };
    };

    return {
      propertyId,
      date,
      arrivals: arrivalReservations.map(mapEntry),
      departures: departureReservations.map(mapEntry),
      arrivalsCount: arrivalReservations.length,
      departuresCount: departureReservations.length,
      inHouseCount,
    };
  }

  // ── 6. OPEN BALANCES ────────────────────────────────────
  async getOpenBalancesReport(params: {
    propertyId: string;
  }): Promise<OpenBalancesReport> {
    const { propertyId } = params;

    const folios = await this.prisma.folio.findMany({
      where: {
        propertyId,
        status: 'open',
        balance: { not: 0 },
      },
      include: {
        reservation: {
          include: { guestProfile: true },
        },
      },
      orderBy: { balance: 'desc' },
    });

    const entries: OpenBalanceEntry[] = folios.map((f: any) => ({
      folioId: f.id,
      reservationId: f.reservationId,
      confirmationNumber: f.reservation?.confirmationNumber ?? null,
      guestName: f.reservation?.guestProfile
        ? `${f.reservation.guestProfile.firstName} ${f.reservation.guestProfile.lastName}`
        : null,
      balance: this.toNum(f.balance),
      status: f.status,
      createdAt: f.createdAt.toISOString(),
    }));

    const totalOpenBalance = entries.reduce((s, e) => s + e.balance, 0);

    return {
      propertyId,
      entries,
      totalOpenBalance: Math.round(totalOpenBalance * 100) / 100,
      count: entries.length,
    };
  }

  // ── 7. CHANNEL / SOURCE PRODUCTION ──────────────────────
  async getChannelProductionReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<ChannelProductionReport> {
    const { propertyId, startDate, endDate } = params;
    const start = new Date(startDate);
    const end = new Date(endDate);

    const reservations = await this.prisma.reservation.findMany({
      where: {
        propertyId,
        bookedAt: { gte: start, lte: new Date(end.getTime() + 86400000) },
        status: { notIn: ['cancelled'] },
      },
      include: {
        rooms: true,
      },
    });

    // Group by source
    const grouped = new Map<string, {
      channelCode: string | null;
      count: number;
      roomNights: number;
      revenue: number;
    }>();

    for (const res of reservations) {
      const key = res.source;
      const existing = grouped.get(key) ?? {
        channelCode: null,
        count: 0,
        roomNights: 0,
        revenue: 0,
      };
      existing.count += 1;

      for (const room of res.rooms) {
        const arrival = new Date(res.arrivalDate);
        const departure = new Date(res.departureDate);
        const nights = Math.max(1, Math.round((departure.getTime() - arrival.getTime()) / 86400000));
        existing.roomNights += nights;
        existing.revenue += this.toNum(room.totalAmount);
      }

      grouped.set(key, existing);
    }

    const rows: ChannelProductionRow[] = [];
    let totalReservations = 0;
    let totalRoomNights = 0;
    let totalRevenue = 0;

    for (const [source, data] of grouped) {
      const avgRevenue = data.count > 0 ? data.revenue / data.count : 0;
      rows.push({
        source,
        channelCode: data.channelCode,
        reservationsCount: data.count,
        roomNights: data.roomNights,
        totalRevenue: Math.round(data.revenue * 100) / 100,
        averageRevenue: Math.round(avgRevenue * 100) / 100,
      });
      totalReservations += data.count;
      totalRoomNights += data.roomNights;
      totalRevenue += data.revenue;
    }

    rows.sort((a, b) => b.totalRevenue - a.totalRevenue);

    return {
      propertyId,
      startDate,
      endDate,
      rows,
      totalReservations,
      totalRoomNights,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
    };
  }

  // ── 8. CASHIER SUMMARY ──────────────────────────────────
  async getCashierSummaryReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<CashierSummaryReport> {
    const { propertyId, startDate, endDate } = params;
    const start = new Date(startDate);
    const end = new Date(endDate);

    const shifts = await this.prisma.cashierShift.findMany({
      where: {
        propertyId,
        openedAt: { gte: start, lte: new Date(end.getTime() + 86400000) },
      },
      include: {
        events: true,
      },
      orderBy: { openedAt: 'desc' },
    });

    const entries: CashierShiftEntry[] = shifts.map((s: any) => {
      const totalAmount = (s.events || []).reduce(
        (sum: number, ev: any) => sum + this.toNum(ev.amount),
        0,
      );
      return {
        shiftId: s.id,
        userId: s.userId,
        openedAt: s.openedAt.toISOString(),
        closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        eventsCount: (s.events || []).length,
        totalAmount: Math.round(totalAmount * 100) / 100,
      };
    });

    const openShifts = entries.filter((e) => !e.closedAt).length;
    const closedShifts = entries.filter((e) => !!e.closedAt).length;
    const grandTotal = entries.reduce((s, e) => s + e.totalAmount, 0);

    return {
      propertyId,
      startDate,
      endDate,
      shifts: entries,
      totalShifts: entries.length,
      openShifts,
      closedShifts,
      grandTotal: Math.round(grandTotal * 100) / 100,
    };
  }

  // ── 9. NIGHT AUDIT SUMMARY ──────────────────────────────
  async getNightAuditSummaryReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<NightAuditSummaryReport> {
    const { propertyId, startDate, endDate } = params;
    const start = new Date(startDate);
    const end = new Date(endDate);

    const runs = await this.prisma.nightAuditRun.findMany({
      where: {
        propertyId,
        businessDate: { gte: start, lte: end },
      },
      include: { warnings: true },
      orderBy: { businessDate: 'desc' },
    });

    const entries: NightAuditSummaryEntry[] = runs.map((r: any) => ({
      runId: r.id,
      businessDate: r.businessDate.toISOString().slice(0, 10),
      status: r.status,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
      roomPostings: r.roomPostings,
      taxPostings: r.taxPostings,
      noShowsMarked: r.noShowsMarked,
      totalCharges: this.toNum(r.totalCharges),
      warningsCount: (r.warnings || []).length,
    }));

    const completedRuns = entries.filter((e) => e.status === 'completed').length;
    const failedRuns = entries.filter((e) => e.status === 'failed').length;
    const totalChargesSum = entries.reduce((s, e) => s + e.totalCharges, 0);

    return {
      propertyId,
      startDate,
      endDate,
      runs: entries,
      totalRuns: entries.length,
      completedRuns,
      failedRuns,
      totalChargesSum: Math.round(totalChargesSum * 100) / 100,
    };
  }
}
