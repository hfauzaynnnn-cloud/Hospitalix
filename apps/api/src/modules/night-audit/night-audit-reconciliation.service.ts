import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ReconciliationSummary } from './dto/night-audit.dto';

@Injectable()
export class NightAuditReconciliationService {
  private readonly logger = new Logger(NightAuditReconciliationService.name);

  private get nightAuditPostingLink() {
    return (this.prisma as any).nightAuditPostingLink;
  }

  constructor(private readonly prisma: PrismaService) {}

  // ── Generate reconciliation summary for a completed run ────

  async generateSummary(
    propertyId: string,
    businessDate: Date,
    runId: string,
  ): Promise<ReconciliationSummary> {
    const bdStr = businessDate.toISOString().slice(0, 10);

    // Get posting links for this run
    const postingLinks = await this.nightAuditPostingLink.findMany({
      where: { runId },
    });

    let totalRoomRevenue = 0;
    let totalPackageRevenue = 0;
    let totalTaxPosted = 0;
    const reservationIds = new Set<string>();
    const folioIds = new Set<string>();

    for (const link of postingLinks) {
      const amount = Number(link.amount);
      reservationIds.add(link.reservationId);
      folioIds.add(link.folioId);

      switch (link.postingType) {
        case 'room_revenue':
          totalRoomRevenue += amount;
          break;
        case 'package_revenue':
          totalPackageRevenue += amount;
          break;
        case 'tax':
          totalTaxPosted += amount;
          break;
        case 'no_show_fee':
          totalRoomRevenue += amount; // no-show fees count as room revenue
          break;
      }
    }

    // Payment summary for the business date
    const payments = await this.prisma.payment.findMany({
      where: {
        propertyId,
        createdAt: {
          gte: new Date(bdStr + 'T00:00:00.000Z'),
          lt: new Date(new Date(bdStr + 'T00:00:00.000Z').getTime() + 86400000),
        },
      },
      include: { paymentMethod: true },
    });

    const byMethodMap = new Map<string, { method: string; total: number; count: number }>();
    let totalPaymentsToday = 0;

    for (const p of payments) {
      const amount = Number(p.amount);
      totalPaymentsToday += amount;
      const methodCode = p.paymentMethod?.code ?? 'unknown';
      const existing = byMethodMap.get(methodCode);
      if (existing) {
        existing.total += amount;
        existing.count++;
      } else {
        byMethodMap.set(methodCode, { method: methodCode, total: amount, count: 1 });
      }
    }

    // Discrepancy detection hooks
    const discrepancies: Array<{ type: string; message: string; amount?: number }> = [];

    // Check if total charges from posting links match run record
    const run = await (this.prisma as any).nightAuditRun.findUnique({
      where: { id: runId },
    });
    if (run) {
      const runTotal = Number(run.totalCharges);
      const linkTotal = Math.round((totalRoomRevenue + totalPackageRevenue + totalTaxPosted) * 100) / 100;
      if (Math.abs(runTotal - linkTotal) > 0.01) {
        discrepancies.push({
          type: 'posting_mismatch',
          message: `Run total ${runTotal} does not match posting link total ${linkTotal}`,
          amount: runTotal - linkTotal,
        });
      }
    }

    // Check for open cashier shifts (shift-close compatibility)
    const openShifts = await this.prisma.cashierShift.findMany({
      where: { propertyId, closedAt: null },
    });
    if (openShifts.length > 0) {
      discrepancies.push({
        type: 'open_cashier_shifts',
        message: `${openShifts.length} cashier shift(s) still open at reconciliation time`,
      });
    }

    // Get the run record for skipped count
    const reservationsSkipped = run?.reservationsSkipped ?? 0;

    return {
      businessDate: bdStr,
      totalRoomRevenue: Math.round(totalRoomRevenue * 100) / 100,
      totalPackageRevenue: Math.round(totalPackageRevenue * 100) / 100,
      totalTaxPosted: Math.round(totalTaxPosted * 100) / 100,
      totalCharges: Math.round((totalRoomRevenue + totalPackageRevenue + totalTaxPosted) * 100) / 100,
      reservationsProcessed: reservationIds.size,
      reservationsSkipped,
      foliosUpdated: folioIds.size,
      paymentSummary: {
        totalPaymentsToday: Math.round(totalPaymentsToday * 100) / 100,
        byMethod: Array.from(byMethodMap.values()).map((m) => ({
          ...m,
          total: Math.round(m.total * 100) / 100,
        })),
      },
      discrepancies,
    };
  }

  // ── Get payment summary for a date range ───────────────────
  // (hook for future cash drawer reconciliation)

  async getPaymentSummaryForDate(
    propertyId: string,
    date: string,
  ): Promise<{
    total: number;
    byMethod: Array<{ method: string; total: number; count: number }>;
  }> {
    const payments = await this.prisma.payment.findMany({
      where: {
        propertyId,
        createdAt: {
          gte: new Date(date + 'T00:00:00.000Z'),
          lt: new Date(new Date(date + 'T00:00:00.000Z').getTime() + 86400000),
        },
      },
      include: { paymentMethod: true },
    });

    const byMethodMap = new Map<string, { method: string; total: number; count: number }>();
    let total = 0;

    for (const p of payments) {
      const amount = Number(p.amount);
      total += amount;
      const methodCode = p.paymentMethod?.code ?? 'unknown';
      const existing = byMethodMap.get(methodCode);
      if (existing) {
        existing.total += amount;
        existing.count++;
      } else {
        byMethodMap.set(methodCode, { method: methodCode, total: amount, count: 1 });
      }
    }

    return {
      total: Math.round(total * 100) / 100,
      byMethod: Array.from(byMethodMap.values()),
    };
  }
}
