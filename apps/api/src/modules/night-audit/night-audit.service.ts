import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BusinessDateService } from './business-date.service';
import { NightAuditValidationService } from './night-audit-validation.service';
import { NightAuditPostingService } from './night-audit-posting.service';
import { NightAuditReconciliationService } from './night-audit-reconciliation.service';
import {
  NightAuditRunResult,
  PostingSummary,
  PreCheckResult,
  ReconciliationSummary,
} from './dto/night-audit.dto';

const SYSTEM_ACTOR = 'SYSTEM_NIGHT_AUDIT';

@Injectable()
export class NightAuditService {
  private readonly logger = new Logger(NightAuditService.name);

  private get nightAuditRun() {
    return (this.prisma as any).nightAuditRun;
  }

  private get nightAuditStepLog() {
    return (this.prisma as any).nightAuditStepLog;
  }

  private get nightAuditRunWarning() {
    return (this.prisma as any).nightAuditRunWarning;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly businessDateService: BusinessDateService,
    private readonly validationService: NightAuditValidationService,
    private readonly postingService: NightAuditPostingService,
    private readonly reconciliationService: NightAuditReconciliationService,
  ) {}

  // ── Convenience delegates ──────────────────────────────────

  async getBusinessDate(propertyId: string) {
    return this.businessDateService.getBusinessDate(propertyId);
  }

  // ── Preview / Pre-check ────────────────────────────────────

  async preview(propertyId: string): Promise<PreCheckResult> {
    const bdInfo = await this.businessDateService.getBusinessDate(propertyId);
    const strategy = await this.businessDateService.getStrategy(propertyId);

    if (['posting_in_progress', 'reconciliation_pending'].includes(bdInfo.auditStatus)) {
      throw new ConflictException('Night audit is already running for this property');
    }

    const businessDate = new Date(bdInfo.currentBusinessDate + 'T00:00:00.000Z');
    return this.validationService.runPreCheck(propertyId, businessDate, strategy);
  }

  // ── Execute full night audit workflow ──────────────────────

  async execute(
    propertyId: string,
    actorUserId: string,
    options?: { skipPrecheck?: boolean; forceCompletion?: boolean; overrideReason?: string },
  ): Promise<NightAuditRunResult> {
    const bdInfo = await this.businessDateService.getBusinessDate(propertyId);
    const strategy = await this.businessDateService.getStrategy(propertyId);

    // Guard: prevent concurrent runs
    if (['posting_in_progress', 'reconciliation_pending'].includes(bdInfo.auditStatus)) {
      throw new ConflictException('Night audit is already running');
    }
    if (bdInfo.isLocked) {
      throw new ConflictException('Business date is locked');
    }

    const businessDate = new Date(bdInfo.currentBusinessDate + 'T00:00:00.000Z');
    const bdStr = bdInfo.currentBusinessDate;

    // Create run record
    let run: any;
    try {
      run = await this.nightAuditRun.create({
        data: {
          propertyId,
          businessDate,
          status: 'pending',
          startedByUserId: actorUserId,
        },
      });
    } catch (err: any) {
      // Unique constraint violation: run already exists for this date
      if (err.code === 'P2002') {
        throw new ConflictException(`Night audit run already exists for business date ${bdStr}`);
      }
      throw err;
    }

    const warnings: Array<{ type: string; entityId: string; message: string }> = [];
    const stepLogs: Array<{ stepName: string; status: string; durationMs?: number }> = [];
    let postingSummary: PostingSummary = {
      roomPostings: 0, packagePostings: 0, taxPostings: 0, noShowsMarked: 0,
      totalRoomRevenue: 0, totalPackageRevenue: 0, totalTaxAmount: 0,
      totalCharges: 0, reservationsProcessed: 0, reservationsSkipped: 0, foliosUpdated: 0,
    };

    try {
      // ── STEP 1: Pre-check ──────────────────────────────────
      await this.updateRunStatus(run.id, 'precheck_pending');
      await this.businessDateService.setAuditStatus(propertyId, 'precheck_pending');

      let precheck: PreCheckResult | null = null;
      if (!options?.skipPrecheck) {
        const stepStart = Date.now();
        await this.logStep(run.id, 'precheck', 'started');

        precheck = await this.validationService.runPreCheck(propertyId, businessDate, strategy);
        await this.validationService.persistValidationItems(run.id, [
          ...precheck.blockingItems,
          ...precheck.warningItems,
          ...precheck.infoItems,
        ]);

        await this.updateRunValidationCounts(run.id, precheck);

        const durationMs = Date.now() - stepStart;
        stepLogs.push({ stepName: 'precheck', status: 'completed', durationMs });
        await this.logStep(run.id, 'precheck', 'completed', { durationMs, ...precheck });

        // Check blocking items
        if (precheck.totalBlocking > 0 && !options?.forceCompletion) {
          await this.updateRunStatus(run.id, 'validation_failed');
          await this.businessDateService.setAuditStatus(propertyId, 'open');

          if (options?.overrideReason) {
            await this.audit.recordEvent({
              actorId: actorUserId,
              propertyId,
              action: 'NIGHT_AUDIT_OVERRIDE_ATTEMPTED',
              entityType: 'night_audit_run',
              entityId: run.id,
              afterState: { reason: options.overrideReason, blockingCount: precheck.totalBlocking },
            });
          }

          return this.buildResult(run.id, propertyId, bdStr, bdStr, 'validation_failed', postingSummary, precheck, warnings, stepLogs, `${precheck.totalBlocking} blocking validation item(s) found`);
        }

        if (options?.forceCompletion && precheck.totalBlocking > 0) {
          await this.audit.recordEvent({
            actorId: actorUserId,
            propertyId,
            action: 'NIGHT_AUDIT_FORCE_COMPLETION',
            entityType: 'night_audit_run',
            entityId: run.id,
            afterState: {
              reason: options.overrideReason ?? 'Forced by operator',
              blockingCount: precheck.totalBlocking,
            },
          });
        }
      } else {
        stepLogs.push({ stepName: 'precheck', status: 'skipped' });
        await this.logStep(run.id, 'precheck', 'skipped');
      }

      await this.updateRunStatus(run.id, 'precheck_done');

      // ── STEP 2: Room/Package Posting ───────────────────────
      await this.updateRunStatus(run.id, 'posting_in_progress');
      await this.businessDateService.setAuditStatus(propertyId, 'posting_in_progress');

      const postStepStart = Date.now();
      await this.logStep(run.id, 'posting', 'started');

      postingSummary = await this.postingService.postNightlyCharges({
        propertyId,
        businessDate,
        runId: run.id,
        strategy,
      });

      const postDuration = Date.now() - postStepStart;
      stepLogs.push({ stepName: 'posting', status: 'completed', durationMs: postDuration });
      await this.logStep(run.id, 'posting', 'completed', { durationMs: postDuration, ...postingSummary });

      await this.updateRunStatus(run.id, 'posting_done');

      // ── STEP 3: No-show processing ────────────────────────
      const noShowStart = Date.now();
      await this.logStep(run.id, 'no_show', 'started');

      const noShowsMarked = await this.postingService.processNoShows({
        propertyId,
        businessDate,
        runId: run.id,
        strategy,
      });
      postingSummary.noShowsMarked = noShowsMarked;

      // Audit each no-show
      if (noShowsMarked > 0) {
        await this.audit.recordEvent({
          actorId: actorUserId,
          propertyId,
          action: 'NIGHT_AUDIT_NO_SHOWS_PROCESSED',
          entityType: 'night_audit_run',
          entityId: run.id,
          afterState: { noShowsMarked },
        });
      }

      const noShowDuration = Date.now() - noShowStart;
      stepLogs.push({ stepName: 'no_show', status: 'completed', durationMs: noShowDuration });
      await this.logStep(run.id, 'no_show', 'completed', { durationMs: noShowDuration, noShowsMarked });

      // ── STEP 4: Reconciliation ─────────────────────────────
      await this.updateRunStatus(run.id, 'reconciliation_pending');
      await this.businessDateService.setAuditStatus(propertyId, 'reconciliation_pending');

      const reconStart = Date.now();
      await this.logStep(run.id, 'reconciliation', 'started');

      const reconciliation = await this.reconciliationService.generateSummary(
        propertyId,
        businessDate,
        run.id,
      );

      const reconDuration = Date.now() - reconStart;
      stepLogs.push({ stepName: 'reconciliation', status: 'completed', durationMs: reconDuration });
      await this.logStep(run.id, 'reconciliation', 'completed', { durationMs: reconDuration });

      // ── STEP 5: Date Roll Forward ─────────────────────────
      let newBusinessDate = bdStr;
      if (strategy.autoRollForward) {
        const rollStart = Date.now();
        await this.logStep(run.id, 'roll_forward', 'started');

        const rollResult = await this.businessDateService.rollForward(propertyId, actorUserId, run.id);
        newBusinessDate = rollResult.newDate;

        const rollDuration = Date.now() - rollStart;
        stepLogs.push({ stepName: 'roll_forward', status: 'completed', durationMs: rollDuration });
        await this.logStep(run.id, 'roll_forward', 'completed', { durationMs: rollDuration, ...rollResult });
      } else {
        stepLogs.push({ stepName: 'roll_forward', status: 'skipped' });
        await this.logStep(run.id, 'roll_forward', 'skipped', { reason: 'autoRollForward disabled' });
        await this.businessDateService.setAuditStatus(propertyId, 'completed');
      }

      // ── STEP 6: Finalize ──────────────────────────────────
      await this.finalizeRun(run.id, actorUserId, postingSummary, reconciliation, precheck);

      // Store legacy warnings for backward compatibility
      if (warnings.length > 0) {
        await this.nightAuditRunWarning.createMany({
          data: warnings.map((w: any) => ({
            runId: run.id,
            type: w.type,
            entityId: w.entityId,
            message: w.message,
          })),
        });
      }

      // Audit event
      await this.audit.recordEvent({
        actorId: actorUserId,
        propertyId,
        action: 'NIGHT_AUDIT_COMPLETED',
        entityType: 'night_audit_run',
        entityId: run.id,
        afterState: {
          businessDate: bdStr,
          newBusinessDate,
          ...postingSummary,
          warningCount: precheck?.totalWarning ?? 0,
        },
      });

      this.logger.log(
        `Night audit completed for property ${propertyId}: ` +
          `date=${bdStr}, roomPostings=${postingSummary.roomPostings}, ` +
          `taxPostings=${postingSummary.taxPostings}, noShows=${postingSummary.noShowsMarked}`,
      );

      return this.buildResult(
        run.id, propertyId, bdStr, newBusinessDate, 'completed',
        postingSummary, precheck, warnings, stepLogs,
      );
    } catch (error: any) {
      // ── FAILURE: unlock and record ────────────────────────
      this.logger.error(
        `Night audit failed for property ${propertyId}: ${error.message}`,
        error.stack,
      );

      await this.businessDateService.setAuditStatus(propertyId, 'open');
      await this.updateRunStatus(run.id, 'failed', error.message);

      await this.audit.recordEvent({
        actorId: actorUserId,
        propertyId,
        action: 'NIGHT_AUDIT_FAILED',
        entityType: 'night_audit_run',
        entityId: run.id,
        afterState: { error: error.message },
      });

      return this.buildResult(
        run.id, propertyId, bdStr, bdStr, 'failed',
        postingSummary, null, warnings, stepLogs, error.message,
      );
    }
  }

  // ── Retry a specific step ──────────────────────────────────

  async retryStep(
    propertyId: string,
    runId: string,
    stepName: string,
    actorUserId: string,
  ): Promise<NightAuditRunResult> {
    const run = await this.nightAuditRun.findFirst({
      where: { id: runId, propertyId },
    });
    if (!run) throw new NotFoundException('Night audit run not found');
    if (run.status !== 'failed' && run.status !== 'validation_failed') {
      throw new BadRequestException('Can only retry a failed or validation_failed run');
    }

    await this.audit.recordEvent({
      actorId: actorUserId,
      propertyId,
      action: 'NIGHT_AUDIT_STEP_RETRY',
      entityType: 'night_audit_run',
      entityId: runId,
      afterState: { stepName },
    });

    // Re-execute the full audit (creating a new run linked to the retry)
    return this.execute(propertyId, actorUserId, { skipPrecheck: stepName !== 'precheck' });
  }

  // ── Force complete (override) ──────────────────────────────

  async forceComplete(
    propertyId: string,
    actorUserId: string,
    reason: string,
    acknowledgeAllWarnings?: boolean,
  ): Promise<NightAuditRunResult> {
    return this.execute(propertyId, actorUserId, {
      forceCompletion: true,
      overrideReason: reason,
    });
  }

  // ── Run History ────────────────────────────────────────────

  async getRunHistory(propertyId: string, limit = 20, status?: string) {
    const where: any = { propertyId };
    if (status) where.status = status;

    return this.nightAuditRun.findMany({
      where,
      include: { warnings: true, stepLogs: true },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
  }

  async getRunById(propertyId: string, runId: string) {
    const run = await this.nightAuditRun.findFirst({
      where: { id: runId, propertyId },
      include: { warnings: true, validationItems: true, postingLinks: true, stepLogs: true },
    });
    if (!run) {
      throw new NotFoundException('Night audit run not found');
    }
    return run;
  }

  // ── Get validation items ───────────────────────────────────

  async getValidationItems(runId: string, severity?: string) {
    return this.validationService.getValidationItems(runId, severity);
  }

  // ── Acknowledge validation item ────────────────────────────

  async acknowledgeValidationItem(
    itemId: string,
    actorUserId: string,
    note?: string,
  ) {
    const result = await this.validationService.acknowledgeItem(itemId, actorUserId, note);

    await this.audit.recordEvent({
      actorId: actorUserId,
      action: 'NIGHT_AUDIT_VALIDATION_ACKNOWLEDGED',
      entityType: 'night_audit_validation_item',
      entityId: itemId,
      afterState: { note },
    });

    return result;
  }

  // ── Override validation item ───────────────────────────────

  async overrideValidationItem(
    itemId: string,
    actorUserId: string,
    reason: string,
  ) {
    const result = await this.validationService.overrideItem(itemId, actorUserId, reason);

    await this.audit.recordEvent({
      actorId: actorUserId,
      action: 'NIGHT_AUDIT_VALIDATION_OVERRIDDEN',
      entityType: 'night_audit_validation_item',
      entityId: itemId,
      afterState: { reason },
    });

    return result;
  }

  // ── Get reconciliation summary ─────────────────────────────

  async getReconciliationSummary(
    propertyId: string,
    runId: string,
  ): Promise<ReconciliationSummary> {
    const run = await this.nightAuditRun.findFirst({
      where: { id: runId, propertyId },
    });
    if (!run) throw new NotFoundException('Night audit run not found');

    return this.reconciliationService.generateSummary(
      propertyId,
      run.businessDate,
      runId,
    );
  }

  // ── Private helpers ────────────────────────────────────────

  private async updateRunStatus(runId: string, status: string, errorMessage?: string): Promise<void> {
    const data: any = { status };
    if (status === 'completed' || status === 'failed') {
      data.finishedAt = new Date();
    }
    if (errorMessage) data.errorMessage = errorMessage;

    await this.nightAuditRun.update({ where: { id: runId }, data });
  }

  private async updateRunValidationCounts(runId: string, precheck: PreCheckResult): Promise<void> {
    await this.nightAuditRun.update({
      where: { id: runId },
      data: {
        blockingCount: precheck.totalBlocking,
        warningCount: precheck.totalWarning,
        infoCount: precheck.totalInfo,
      },
    });
  }

  private async finalizeRun(
    runId: string,
    actorUserId: string,
    posting: PostingSummary,
    reconciliation: ReconciliationSummary,
    precheck: PreCheckResult | null,
  ): Promise<void> {
    await this.nightAuditRun.update({
      where: { id: runId },
      data: {
        status: 'completed',
        completedByUserId: actorUserId,
        finishedAt: new Date(),
        roomPostings: posting.roomPostings,
        packagePostings: posting.packagePostings,
        taxPostings: posting.taxPostings,
        noShowsMarked: posting.noShowsMarked,
        totalRoomRevenue: posting.totalRoomRevenue,
        totalPackageRevenue: posting.totalPackageRevenue,
        totalTaxAmount: posting.totalTaxAmount,
        totalCharges: posting.totalCharges,
        reservationsProcessed: posting.reservationsProcessed,
        reservationsSkipped: posting.reservationsSkipped,
        foliosUpdated: posting.foliosUpdated,
        blockingCount: precheck?.totalBlocking ?? 0,
        warningCount: precheck?.totalWarning ?? 0,
        infoCount: precheck?.totalInfo ?? 0,
        summaryJson: reconciliation as any,
      },
    });
  }

  private async logStep(
    runId: string,
    stepName: string,
    status: string,
    details?: Record<string, any>,
    error?: string,
  ): Promise<void> {
    try {
      await this.nightAuditStepLog.create({
        data: {
          runId,
          stepName,
          status,
          details: details ? (details as any) : undefined,
          error,
          completedAt: status === 'completed' || status === 'failed' ? new Date() : undefined,
        },
      });
    } catch {
      // Step logging must never break the main flow
    }
  }

  private buildResult(
    runId: string,
    propertyId: string,
    businessDate: string,
    newBusinessDate: string,
    status: string,
    posting: PostingSummary,
    precheck: PreCheckResult | null,
    warnings: Array<{ type: string; entityId: string; message: string }>,
    stepLogs: Array<{ stepName: string; status: string; durationMs?: number }>,
    errorMessage?: string,
  ): NightAuditRunResult {
    return {
      runId,
      propertyId,
      businessDate,
      newBusinessDate,
      status,
      postingSummary: posting,
      validationSummary: {
        blockingCount: precheck?.totalBlocking ?? 0,
        warningCount: precheck?.totalWarning ?? 0,
        infoCount: precheck?.totalInfo ?? 0,
      },
      warnings,
      stepLogs,
      errorMessage,
    };
  }
}
