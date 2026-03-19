import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BusinessDateService, NightAuditStrategyConfig } from './business-date.service';
import { ValidationItemResult, PreCheckResult } from './dto/night-audit.dto';

@Injectable()
export class NightAuditValidationService {
  private readonly logger = new Logger(NightAuditValidationService.name);

  private get nightAuditValidationItem() {
    return (this.prisma as any).nightAuditValidationItem;
  }

  private get channelConflict() {
    return (this.prisma as any).channelConflict;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly businessDateService: BusinessDateService,
  ) {}

  // ── Run full pre-check validation ──────────────────────────

  async runPreCheck(
    propertyId: string,
    businessDate: Date,
    strategy: NightAuditStrategyConfig,
  ): Promise<PreCheckResult> {
    const bdStr = businessDate.toISOString().slice(0, 10);
    const items: ValidationItemResult[] = [];

    // 1. Checked-in reservations missing room assignment
    if (strategy.requireRoomAssignment) {
      const unassigned = await this.prisma.reservationRoom.findMany({
        where: {
          roomId: null,
          reservation: { propertyId, status: 'checked_in' },
        },
        select: { id: true, reservationId: true },
      });
      for (const u of unassigned) {
        items.push({
          id: '',
          severity: 'blocking',
          category: 'unassigned_room',
          entityType: 'reservation_room',
          entityId: u.id,
          message: `Reservation room ${u.id} (reservation ${u.reservationId}) has no physical room assigned`,
          status: 'open',
        });
      }
    }

    // 2. Departures not checked out (departure date <= business date, still checked_in)
    const overdueCheckouts = await this.prisma.reservation.findMany({
      where: {
        propertyId,
        status: 'checked_in',
        departureDate: { lte: businessDate },
      },
      select: { id: true, confirmationNumber: true, departureDate: true },
    });
    for (const r of overdueCheckouts) {
      items.push({
        id: '',
        severity: 'warning',
        category: 'departure_not_checked_out',
        entityType: 'reservation',
        entityId: r.id,
        message: `Reservation ${r.confirmationNumber} has departure date ${r.departureDate.toISOString().slice(0, 10)} but is still checked in`,
        status: 'open',
      });
    }

    // 3. Arrivals still pending after date cutoff (confirmed, arrival <= business date)
    const pendingArrivals = await this.prisma.reservation.findMany({
      where: {
        propertyId,
        status: 'confirmed',
        arrivalDate: { lte: businessDate },
      },
      select: { id: true, confirmationNumber: true, arrivalDate: true },
    });
    for (const r of pendingArrivals) {
      items.push({
        id: '',
        severity: 'info',
        category: 'pending_arrival',
        entityType: 'reservation',
        entityId: r.id,
        message: `Reservation ${r.confirmationNumber} with arrival ${r.arrivalDate.toISOString().slice(0, 10)} is still in confirmed status`,
        status: 'open',
      });
    }

    // 4. Open folios with invalid states (e.g., void folios with balance)
    const problematicFolios = await this.prisma.folio.findMany({
      where: {
        propertyId,
        OR: [
          { status: 'void', balance: { not: 0 } },
          {
            status: 'open',
            reservation: { status: { in: ['cancelled', 'no_show'] } },
            balance: { not: 0 },
          },
        ],
      },
      select: { id: true, status: true, balance: true, reservationId: true },
    });
    for (const f of problematicFolios) {
      items.push({
        id: '',
        severity: 'warning',
        category: 'folio_anomaly',
        entityType: 'folio',
        entityId: f.id,
        message: `Folio ${f.id} has status=${f.status} with balance=${f.balance} (reservation ${f.reservationId})`,
        status: 'open',
      });
    }

    // 5. Reservations with inconsistent status (checked_in but no stay record)
    const checkedInNoStay = await this.prisma.reservation.findMany({
      where: {
        propertyId,
        status: 'checked_in',
        stayRecord: null,
      },
      select: { id: true, confirmationNumber: true },
    });
    for (const r of checkedInNoStay) {
      items.push({
        id: '',
        severity: 'warning',
        category: 'inconsistent_reservation_status',
        entityType: 'reservation',
        entityId: r.id,
        message: `Reservation ${r.confirmationNumber} is checked_in but has no stay record`,
        status: 'open',
      });
    }

    // 6. Open cashier shifts
    const openShifts = await this.prisma.cashierShift.findMany({
      where: { propertyId, closedAt: null },
      select: { id: true, userId: true },
    });
    for (const s of openShifts) {
      items.push({
        id: '',
        severity: 'warning',
        category: 'open_cashier_shift',
        entityType: 'cashier_shift',
        entityId: s.id,
        message: `Cashier shift ${s.id} (user ${s.userId}) is still open`,
        status: 'open',
      });
    }

    // 7. Checked-in reservations with open folio balances (info only)
    const openBalances = await this.prisma.folio.findMany({
      where: {
        propertyId,
        status: 'open',
        balance: { not: 0 },
        reservation: { status: 'checked_in' },
      },
      select: { id: true, balance: true, reservationId: true },
    });
    for (const f of openBalances) {
      items.push({
        id: '',
        severity: 'info',
        category: 'open_balance',
        entityType: 'folio',
        entityId: f.id,
        message: `Folio ${f.id} has open balance of ${f.balance} (reservation ${f.reservationId})`,
        status: 'open',
      });
    }

    // 8. Unresolved channel conflicts (if configured as blocking)
    if (strategy.blockOnUnresolvedConflicts) {
      try {
        const openConflicts = await this.channelConflict.findMany({
          where: { propertyId, status: 'OPEN' },
          select: { id: true, conflictType: true, externalBookingId: true },
        });
        for (const c of openConflicts) {
          items.push({
            id: '',
            severity: 'blocking',
            category: 'unresolved_channel_conflict',
            entityType: 'channel_conflict',
            entityId: c.id,
            message: `Unresolved channel conflict ${c.conflictType} for booking ${c.externalBookingId}`,
            status: 'open',
          });
        }
      } catch {
        // Channel conflict model may not exist yet — skip silently
      }
    }

    // 9. Check for existing completed run on same business date (idempotency)
    const existingRun = await (this.prisma as any).nightAuditRun.findFirst({
      where: {
        propertyId,
        businessDate,
        status: 'completed',
      },
    });
    if (existingRun) {
      items.push({
        id: '',
        severity: 'blocking',
        category: 'duplicate_run',
        entityType: 'night_audit_run',
        entityId: existingRun.id,
        message: `Night audit already completed for business date ${bdStr}`,
        status: 'open',
      });
    }

    const blocking = items.filter((i) => i.severity === 'blocking');
    const warnings = items.filter((i) => i.severity === 'warning');
    const info = items.filter((i) => i.severity === 'info');

    const canProceed =
      blocking.length === 0 ||
      (!strategy.requireZeroBlockingItems && blocking.every((b) => b.category === 'duplicate_run') === false);

    return {
      canProceed: blocking.length === 0,
      businessDate: bdStr,
      blockingItems: blocking,
      warningItems: warnings,
      infoItems: info,
      totalBlocking: blocking.length,
      totalWarning: warnings.length,
      totalInfo: info.length,
    };
  }

  // ── Persist validation items to a run ──────────────────────

  async persistValidationItems(
    runId: string,
    items: ValidationItemResult[],
  ): Promise<void> {
    if (items.length === 0) return;
    await this.nightAuditValidationItem.createMany({
      data: items.map((item) => ({
        runId,
        severity: item.severity,
        category: item.category,
        entityType: item.entityType,
        entityId: item.entityId,
        message: item.message,
        status: 'open',
      })),
    });
  }

  // ── Get validation items for a run ─────────────────────────

  async getValidationItems(
    runId: string,
    severity?: string,
  ): Promise<any[]> {
    const where: any = { runId };
    if (severity) where.severity = severity;
    return this.nightAuditValidationItem.findMany({
      where,
      orderBy: { severity: 'asc' },
    });
  }

  // ── Acknowledge a validation item ──────────────────────────

  async acknowledgeItem(
    itemId: string,
    actorUserId: string,
    note?: string,
  ): Promise<any> {
    const item = await this.nightAuditValidationItem.findUnique({
      where: { id: itemId },
    });
    if (!item) throw new Error('Validation item not found');
    if (item.status !== 'open') throw new Error('Item is not in open status');

    return this.nightAuditValidationItem.update({
      where: { id: itemId },
      data: {
        status: 'acknowledged',
        acknowledgedBy: actorUserId,
        acknowledgedAt: new Date(),
        overrideReason: note ?? null,
      },
    });
  }

  // ── Override a validation item ─────────────────────────────

  async overrideItem(
    itemId: string,
    actorUserId: string,
    reason: string,
  ): Promise<any> {
    const item = await this.nightAuditValidationItem.findUnique({
      where: { id: itemId },
    });
    if (!item) throw new Error('Validation item not found');
    if (item.status !== 'open' && item.status !== 'acknowledged') {
      throw new Error('Item cannot be overridden in current status');
    }

    return this.nightAuditValidationItem.update({
      where: { id: itemId },
      data: {
        status: 'overridden',
        acknowledgedBy: actorUserId,
        acknowledgedAt: new Date(),
        overrideReason: reason,
      },
    });
  }
}
