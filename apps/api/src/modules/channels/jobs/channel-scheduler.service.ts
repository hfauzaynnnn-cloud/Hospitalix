import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { ChannelJobProducer } from './channel-job.producer';
import { ChannelSyncTriggerService } from './channel-sync-trigger.service';
import { ChannelReconciliationService } from '../channel-reconciliation.service';

/**
 * ChannelSchedulerService
 *
 * Runs periodic background tasks for the channel manager:
 *
 * 1. **Booking Poll** — polls all active channels for new reservations
 *    at a configurable interval (CHANNEL_POLL_INTERVAL_MS, default 15 min).
 *
 * 2. **Full ARI Resync** — re-pushes all rates/availability/restrictions
 *    for every active channel at a configurable interval
 *    (CHANNEL_ARI_RESYNC_INTERVAL_MS, default 24h).
 *
 * 3. **Stale-Sync Detection** — scans for channels whose lastSyncAt is
 *    older than the threshold (CHANNEL_STALE_HOURS, default 24h).
 *    Triggers a reconciliation health check for each stale channel.
 *
 * 4. **Auto-Recovery** — when CHANNEL_AUTO_RECOVERY_ENABLED=true,
 *    automatically re-enqueues dead-letter and failed jobs for unhealthy
 *    channels discovered by the stale-sync scan.
 *
 * All intervals use setInterval + OnModuleInit/OnModuleDestroy lifecycle
 * hooks, consistent with the existing AriDebounceService pattern and
 * avoiding an extra @nestjs/schedule dependency.
 *
 * ⚠️ Single-instance caveat: same as AriDebounceService — each replica
 * runs its own timers independently. The downstream idempotency keys
 * in ChannelJobProducer ensure no duplicate work.
 */
@Injectable()
export class ChannelSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChannelSchedulerService.name);

  // ── Configurable intervals ──────────────────────────────────
  private readonly pollIntervalMs: number;
  private readonly ariResyncIntervalMs: number;
  private readonly staleScanIntervalMs: number;
  private readonly staleHoursThreshold: number;
  private readonly autoRecoveryEnabled: boolean;
  private readonly ariResyncFutureDays: number;
  private readonly pollWindowHours: number;

  // ── Timer handles ───────────────────────────────────────────
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private resyncTimer: ReturnType<typeof setInterval> | null = null;
  private staleScanTimer: ReturnType<typeof setInterval> | null = null;

  // ── Guards against overlapping runs ─────────────────────────
  private pollRunning = false;
  private resyncRunning = false;
  private staleScanRunning = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly jobProducer: ChannelJobProducer,
    private readonly syncTrigger: ChannelSyncTriggerService,
    private readonly reconciliation: ChannelReconciliationService,
  ) {
    // Defaults: poll every 15 min, ARI resync every 24h, stale scan every 1h
    this.pollIntervalMs = this.parseConfigInt('CHANNEL_POLL_INTERVAL_MS', 15 * 60 * 1000);
    this.ariResyncIntervalMs = this.parseConfigInt('CHANNEL_ARI_RESYNC_INTERVAL_MS', 24 * 60 * 60 * 1000);
    this.staleScanIntervalMs = this.parseConfigInt('CHANNEL_STALE_SCAN_INTERVAL_MS', 60 * 60 * 1000);
    this.staleHoursThreshold = this.parseConfigInt('CHANNEL_STALE_HOURS', 24);
    this.autoRecoveryEnabled = this.config.get<string>('CHANNEL_AUTO_RECOVERY_ENABLED', 'false') === 'true';
    this.ariResyncFutureDays = this.parseConfigInt('CHANNEL_ARI_FUTURE_DAYS', 365);
    this.pollWindowHours = this.parseConfigInt('CHANNEL_POLL_WINDOW_HOURS', 24);
  }

  // ── Lifecycle ───────────────────────────────────────────────

  onModuleInit(): void {
    // Don't start timers in test environment
    if (process.env.NODE_ENV === 'test') return;

    this.pollTimer = setInterval(() => {
      void this.runBookingPoll();
    }, this.pollIntervalMs);

    this.resyncTimer = setInterval(() => {
      void this.runFullAriResync();
    }, this.ariResyncIntervalMs);

    this.staleScanTimer = setInterval(() => {
      void this.runStaleSyncScan();
    }, this.staleScanIntervalMs);

    this.logger.log(
      `Scheduler started: poll=${this.pollIntervalMs}ms, resync=${this.ariResyncIntervalMs}ms, staleScan=${this.staleScanIntervalMs}ms, autoRecovery=${this.autoRecoveryEnabled}`,
    );
  }

  onModuleDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.resyncTimer) clearInterval(this.resyncTimer);
    if (this.staleScanTimer) clearInterval(this.staleScanTimer);
    this.logger.log('Scheduler stopped');
  }

  // ── 1. Periodic Booking Poll ────────────────────────────────

  /**
   * Polls all active channels for new reservations.
   * Only channels with status=ACTIVE and credentialsEncrypted set are polled.
   */
  async runBookingPoll(): Promise<{ channelsPolled: number; errors: number }> {
    if (this.pollRunning) {
      this.logger.debug('Booking poll skipped — previous run still active');
      return { channelsPolled: 0, errors: 0 };
    }

    this.pollRunning = true;
    let channelsPolled = 0;
    let errors = 0;

    try {
      const channels = await this.prisma.channel.findMany({
        where: { status: 'ACTIVE', credentialsEncrypted: { not: null } },
        select: {
          id: true,
          propertyId: true,
          channelCode: true,
          credentialsEncrypted: true,
        },
      });

      const windowEnd = new Date();
      const windowStart = new Date(Date.now() - this.pollWindowHours * 60 * 60 * 1000);

      for (const channel of channels) {
        try {
          await this.jobProducer.enqueueBookingPoll({
            channelId: channel.id,
            propertyId: channel.propertyId,
            channelCode: channel.channelCode,
            credentials: this.parseCredentials(channel.credentialsEncrypted),
            windowStartDate: windowStart.toISOString(),
            windowEndDate: windowEnd.toISOString(),
          });
          channelsPolled++;
        } catch (err: any) {
          errors++;
          this.logger.error(
            `Scheduled poll failed for channel ${channel.id}: ${err.message}`,
          );
        }
      }

      if (channelsPolled > 0) {
        await this.audit.recordEvent({
          actorId: 'system',
          propertyId: channels[0]?.propertyId ?? 'system',
          action: 'SCHEDULED_BOOKING_POLL',
          entityType: 'channel',
          entityId: 'scheduler',
          beforeState: null,
          afterState: { channelsPolled, errors },
          ipAddress: null,
        });
      }

      this.logger.log(`Scheduled booking poll complete: ${channelsPolled} channels polled, ${errors} errors`);
    } catch (err: any) {
      this.logger.error(`Scheduled booking poll failed: ${err.message}`);
    } finally {
      this.pollRunning = false;
    }

    return { channelsPolled, errors };
  }

  // ── 2. Periodic Full ARI Resync ─────────────────────────────

  /**
   * Re-publishes all ARI data for every active channel with push-enabled
   * mappings. Uses ChannelSyncTriggerService.onAriDataChanged() to enqueue
   * jobs per-channel through the standard pipeline.
   */
  async runFullAriResync(): Promise<{ channelsResynced: number; jobsEnqueued: number; errors: number }> {
    if (this.resyncRunning) {
      this.logger.debug('ARI resync skipped — previous run still active');
      return { channelsResynced: 0, jobsEnqueued: 0, errors: 0 };
    }

    this.resyncRunning = true;
    let channelsResynced = 0;
    let jobsEnqueued = 0;
    let errors = 0;

    try {
      // Find distinct propertyIds with active channels
      const channels = await this.prisma.channel.findMany({
        where: { status: 'ACTIVE' },
        select: { propertyId: true },
        distinct: ['propertyId'],
      });

      const today = new Date().toISOString().slice(0, 10);
      const futureDate = new Date(
        Date.now() + this.ariResyncFutureDays * 24 * 60 * 60 * 1000,
      ).toISOString().slice(0, 10);

      for (const { propertyId } of channels) {
        try {
          const jobIds = await this.syncTrigger.onAriDataChanged({
            propertyId,
            trigger: 'manual',
            startDate: today,
            endDate: futureDate,
          });
          channelsResynced++;
          jobsEnqueued += jobIds.length;
        } catch (err: any) {
          errors++;
          this.logger.error(
            `Scheduled ARI resync failed for property ${propertyId}: ${err.message}`,
          );
        }
      }

      if (channelsResynced > 0) {
        await this.audit.recordEvent({
          actorId: 'system',
          propertyId: channels[0]?.propertyId ?? 'system',
          action: 'SCHEDULED_ARI_RESYNC',
          entityType: 'channel',
          entityId: 'scheduler',
          beforeState: null,
          afterState: { channelsResynced, jobsEnqueued, errors },
          ipAddress: null,
        });
      }

      this.logger.log(
        `Scheduled ARI resync complete: ${channelsResynced} properties, ${jobsEnqueued} jobs, ${errors} errors`,
      );
    } catch (err: any) {
      this.logger.error(`Scheduled ARI resync failed: ${err.message}`);
    } finally {
      this.resyncRunning = false;
    }

    return { channelsResynced, jobsEnqueued, errors };
  }

  // ── 3. Stale-Sync Detection + Auto-Recovery ─────────────────

  /**
   * Scans all active channels for stale syncs (lastSyncAt older than threshold).
   * For each stale channel, runs a reconciliation health check.
   * If auto-recovery is enabled and the channel is unhealthy, attempts
   * to recover failed syncs and dead-letter jobs.
   */
  async runStaleSyncScan(): Promise<{
    staleChannels: number;
    healthChecks: number;
    autoRecoveries: number;
    errors: number;
  }> {
    if (this.staleScanRunning) {
      this.logger.debug('Stale sync scan skipped — previous run still active');
      return { staleChannels: 0, healthChecks: 0, autoRecoveries: 0, errors: 0 };
    }

    this.staleScanRunning = true;
    let staleChannels = 0;
    let healthChecks = 0;
    let autoRecoveries = 0;
    let errors = 0;

    try {
      const staleThreshold = new Date(
        Date.now() - this.staleHoursThreshold * 60 * 60 * 1000,
      );

      const channels = await this.prisma.channel.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { lastSyncAt: null },
            { lastSyncAt: { lt: staleThreshold } },
          ],
        },
        select: { id: true, propertyId: true, channelCode: true, lastSyncAt: true },
      });

      staleChannels = channels.length;

      for (const channel of channels) {
        try {
          const summary = await this.reconciliation.getHealthSummary(
            channel.propertyId,
            channel.id,
          );
          healthChecks++;

          if (!summary.isHealthy && this.autoRecoveryEnabled) {
            this.logger.log(
              `Auto-recovery triggered for channel ${channel.id} (property=${channel.propertyId})`,
            );

            try {
              await this.reconciliation.recoverFailedSyncs(channel.propertyId, channel.id);
              await this.reconciliation.recoverDeadLetterJobs(channel.propertyId, channel.id);
              autoRecoveries++;
            } catch (recoverErr: any) {
              errors++;
              this.logger.error(
                `Auto-recovery failed for channel ${channel.id}: ${recoverErr.message}`,
              );
            }
          }
        } catch (err: any) {
          errors++;
          this.logger.error(
            `Health check failed for channel ${channel.id}: ${err.message}`,
          );
        }
      }

      if (staleChannels > 0) {
        await this.audit.recordEvent({
          actorId: 'system',
          propertyId: channels[0]?.propertyId ?? 'system',
          action: 'SCHEDULED_STALE_SYNC_SCAN',
          entityType: 'channel',
          entityId: 'scheduler',
          beforeState: null,
          afterState: { staleChannels, healthChecks, autoRecoveries, errors },
          ipAddress: null,
        });
      }

      this.logger.log(
        `Stale sync scan complete: ${staleChannels} stale, ${healthChecks} checked, ${autoRecoveries} recovered, ${errors} errors`,
      );
    } catch (err: any) {
      this.logger.error(`Stale sync scan failed: ${err.message}`);
    } finally {
      this.staleScanRunning = false;
    }

    return { staleChannels, healthChecks, autoRecoveries, errors };
  }

  // ── Helpers ─────────────────────────────────────────────────

  private parseConfigInt(key: string, defaultValue: number): number {
    const raw = this.config.get<string>(key);
    if (raw == null) return defaultValue;
    const parsed = parseInt(raw, 10);
    return isNaN(parsed) ? defaultValue : parsed;
  }

  private parseCredentials(encrypted: string | null): Record<string, unknown> {
    if (!encrypted) return {};
    try {
      return JSON.parse(encrypted);
    } catch {
      return {};
    }
  }
}
