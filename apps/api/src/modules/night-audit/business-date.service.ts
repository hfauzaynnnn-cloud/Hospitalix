import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export interface BusinessDateInfo {
  propertyId: string;
  currentBusinessDate: string;
  auditStatus: string;
  isLocked: boolean;
  openedAt: Date | null;
  closedAt: Date | null;
  lastAuditRun: Date | null;
  notes: string | null;
}

export interface NightAuditStrategyConfig {
  autoPostRoomCharges: boolean;
  autoPostPackageCharges: boolean;
  requireZeroBlockingItems: boolean;
  allowWarningOnlyCompletion: boolean;
  requireRoomAssignment: boolean;
  blockOnUnresolvedConflicts: boolean;
  autoRollForward: boolean;
  autoRunEnabled: boolean;
  checkoutCutoffHour: number | null;
  postNoShowFee: boolean;
}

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

@Injectable()
export class BusinessDateService {
  private readonly logger = new Logger(BusinessDateService.name);

  private get bdc() {
    return (this.prisma as any).businessDateControl;
  }

  private get nightAuditStrategy() {
    return (this.prisma as any).nightAuditStrategy;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Get current business date ──────────────────────────────

  async getBusinessDate(propertyId: string): Promise<BusinessDateInfo> {
    const bdc = await this.bdc.findUnique({ where: { propertyId } });
    if (!bdc) {
      throw new NotFoundException('Business date control not found for property');
    }
    return {
      propertyId,
      currentBusinessDate: bdc.currentBusinessDate.toISOString().slice(0, 10),
      auditStatus: bdc.auditStatus,
      isLocked: bdc.isLocked ?? false,
      openedAt: bdc.openedAt ?? null,
      closedAt: bdc.closedAt ?? null,
      lastAuditRun: bdc.lastAuditRun ?? null,
      notes: bdc.notes ?? null,
    };
  }

  // ── Set audit status ───────────────────────────────────────

  async setAuditStatus(propertyId: string, status: string): Promise<void> {
    await this.bdc.update({
      where: { propertyId },
      data: { auditStatus: status },
    });
  }

  // ── Lock / Unlock ──────────────────────────────────────────

  async lockBusinessDate(propertyId: string, actorUserId: string): Promise<void> {
    const bdcRec = await this.bdc.findUnique({ where: { propertyId } });
    if (!bdcRec) throw new NotFoundException('Business date control not found');
    if (bdcRec.isLocked) throw new ConflictException('Business date is already locked');

    await this.bdc.update({
      where: { propertyId },
      data: { isLocked: true },
    });

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'BUSINESS_DATE_LOCKED',
      entityType: 'business_date_control',
      entityId: propertyId,
      afterState: { businessDate: bdcRec.currentBusinessDate.toISOString().slice(0, 10) },
    });
  }

  async unlockBusinessDate(propertyId: string, actorUserId: string): Promise<void> {
    const bdcRec = await this.bdc.findUnique({ where: { propertyId } });
    if (!bdcRec) throw new NotFoundException('Business date control not found');
    if (!bdcRec.isLocked) throw new BadRequestException('Business date is not locked');

    await this.bdc.update({
      where: { propertyId },
      data: { isLocked: false },
    });

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'BUSINESS_DATE_UNLOCKED',
      entityType: 'business_date_control',
      entityId: propertyId,
      afterState: { businessDate: bdcRec.currentBusinessDate.toISOString().slice(0, 10) },
    });
  }

  // ── Close current date and roll forward ────────────────────

  async rollForward(
    propertyId: string,
    actorUserId: string,
    runId: string,
  ): Promise<{ previousDate: string; newDate: string }> {
    const bdcRec = await this.bdc.findUnique({ where: { propertyId } });
    if (!bdcRec) throw new NotFoundException('Business date control not found');

    const currentDate = bdcRec.currentBusinessDate;
    const currentDateStr = currentDate.toISOString().slice(0, 10);

    // Prevent duplicate closure
    if (bdcRec.closedAt && bdcRec.auditStatus === 'completed') {
      throw new ConflictException(`Business date ${currentDateStr} already closed`);
    }

    const nextDate = new Date(currentDate);
    nextDate.setDate(nextDate.getDate() + 1);
    const nextDateStr = nextDate.toISOString().slice(0, 10);

    await this.bdc.update({
      where: { propertyId },
      data: {
        currentBusinessDate: nextDate,
        auditStatus: 'open',
        isLocked: false,
        closedAt: new Date(),
        closedByUserId: actorUserId,
        openedAt: new Date(),
        openedByUserId: actorUserId,
        lastAuditRunId: runId,
        lastAuditRun: new Date(),
        notes: null,
      },
    });

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'BUSINESS_DATE_ROLLED_FORWARD',
      entityType: 'business_date_control',
      entityId: propertyId,
      beforeState: { businessDate: currentDateStr },
      afterState: { businessDate: nextDateStr, runId },
    });

    this.logger.log(`Business date rolled forward: ${currentDateStr} → ${nextDateStr} for property ${propertyId}`);

    return { previousDate: currentDateStr, newDate: nextDateStr };
  }

  // ── Manual date set (admin) ────────────────────────────────

  async setBusinessDate(
    propertyId: string,
    dateStr: string,
    actorUserId: string,
    notes?: string,
  ): Promise<BusinessDateInfo> {
    const bdcRec = await this.bdc.findUnique({ where: { propertyId } });
    if (!bdcRec) throw new NotFoundException('Business date control not found');

    const previousDate = bdcRec.currentBusinessDate.toISOString().slice(0, 10);
    const newDate = new Date(dateStr + 'T00:00:00.000Z');

    if (isNaN(newDate.getTime())) {
      throw new BadRequestException('Invalid date format. Use YYYY-MM-DD');
    }

    if (bdcRec.isLocked) {
      throw new ConflictException('Cannot change business date while locked');
    }

    await this.bdc.update({
      where: { propertyId },
      data: {
        currentBusinessDate: newDate,
        openedAt: new Date(),
        openedByUserId: actorUserId,
        closedAt: null,
        closedByUserId: null,
        notes: notes ?? null,
      },
    });

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'BUSINESS_DATE_MANUAL_SET',
      entityType: 'business_date_control',
      entityId: propertyId,
      beforeState: { businessDate: previousDate },
      afterState: { businessDate: dateStr, notes },
    });

    return this.getBusinessDate(propertyId);
  }

  // ── Strategy ───────────────────────────────────────────────

  async getStrategy(propertyId: string): Promise<NightAuditStrategyConfig> {
    const strategy = await this.nightAuditStrategy.findUnique({
      where: { propertyId },
    });
    if (!strategy) return { ...DEFAULT_STRATEGY };
    return {
      autoPostRoomCharges: strategy.autoPostRoomCharges,
      autoPostPackageCharges: strategy.autoPostPackageCharges,
      requireZeroBlockingItems: strategy.requireZeroBlockingItems,
      allowWarningOnlyCompletion: strategy.allowWarningOnlyCompletion,
      requireRoomAssignment: strategy.requireRoomAssignment,
      blockOnUnresolvedConflicts: strategy.blockOnUnresolvedConflicts,
      autoRollForward: strategy.autoRollForward,
      autoRunEnabled: strategy.autoRunEnabled,
      checkoutCutoffHour: strategy.checkoutCutoffHour,
      postNoShowFee: strategy.postNoShowFee,
    };
  }

  async updateStrategy(
    propertyId: string,
    updates: Partial<NightAuditStrategyConfig>,
    actorUserId: string,
  ): Promise<NightAuditStrategyConfig> {
    const existing = await this.nightAuditStrategy.findUnique({
      where: { propertyId },
    });

    const data = { ...updates };

    if (existing) {
      await this.nightAuditStrategy.update({
        where: { propertyId },
        data,
      });
    } else {
      await this.nightAuditStrategy.create({
        data: { propertyId, ...data },
      });
    }

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'NIGHT_AUDIT_STRATEGY_UPDATED',
      entityType: 'night_audit_strategy',
      entityId: propertyId,
      beforeState: existing ? { ...existing } : null,
      afterState: data,
    });

    return this.getStrategy(propertyId);
  }
}
