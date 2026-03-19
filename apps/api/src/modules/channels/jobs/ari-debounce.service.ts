import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelSyncTriggerService } from './channel-sync-trigger.service';
import { AriPushJobPayload } from './channel-job.types';

/**
 * Debounce/coalescing window for ARI push events.
 *
 * === Why in-process debounce? ===
 * This implementation uses Node.js in-process timers to batch rapid consecutive
 * ARI-affecting changes (rate edits, restriction edits, reservation state changes)
 * into a single push per property.
 *
 * === ⚠️ Single-instance caveat ===
 * This debounce is process-local. If the API runs as multiple horizontal replicas
 * (e.g., Kubernetes pods), each replica maintains its own debounce map independently.
 * In that case, distinct replicas may each enqueue their own ARI push job — which is
 * safe because ChannelJobProducer uses idempotency keys, so the downstream consumer
 * will deduplicate. However, we will still have multiple jobs per timeline window.
 *
 * For full multi-instance coalescing, this layer should later be moved to a Redis-backed
 * approach (e.g., a Redis script with SETNX + TTL, or a BullMQ coalescing job key).
 * That refactor is deferred — do not prematurely optimise.
 *
 * === Design choices ===
 * - Debounce key: `propertyId` only. All ARI change types (rates, restrictions,
 *   availability) are coalesced into a single ARI batch per property, because
 *   ChannelSyncTriggerService already dispatches a full ARI push regardless of trigger type.
 *   Fewer jobs = fewer duplicate OTA HTTP calls.
 * - Date range: coalesced as `min(startDate), max(endDate)` across all pending events
 *   for the same property. Wider is always safe for ARI pushes.
 * - Trigger: coalesced to the first trigger type received (used for audit/logging only).
 */

interface PendingFlush {
  timer: ReturnType<typeof setTimeout>;
  startDate: string; // ISO date yyyy-MM-dd
  endDate: string;   // ISO date yyyy-MM-dd
  trigger: AriPushJobPayload['trigger'];
}

/**
 * How many days into the future to push ARI when a base rate changes (affecting
 * all future sell dates). Configurable via `CHANNEL_ARI_FUTURE_DAYS` env var.
 *
 * This constant is also exported so callers can calculate the endDate themselves
 * before passing it in (e.g. RatesService, for setRatePlanRate).
 */
export const DEFAULT_ARI_FUTURE_DAYS = 365;

@Injectable()
export class AriDebounceService implements OnModuleDestroy {
  private readonly logger = new Logger(AriDebounceService.name);

  /** Debounce window in milliseconds. Configurable via CHANNEL_DEBOUNCE_MS (default 2000). */
  private readonly debounceMs: number;

  /** Future horizon in days for base-rate changes. Configurable via CHANNEL_ARI_FUTURE_DAYS. */
  readonly futureDays: number;

  /** Pending flush keyed by propertyId. */
  private readonly pending = new Map<string, PendingFlush>();

  constructor(
    private readonly trigger: ChannelSyncTriggerService,
    private readonly config: ConfigService,
  ) {
    this.debounceMs = parseInt(
      this.config.get<string>('CHANNEL_DEBOUNCE_MS', '2000'),
      10,
    );
    this.futureDays = parseInt(
      this.config.get<string>('CHANNEL_ARI_FUTURE_DAYS', String(DEFAULT_ARI_FUTURE_DAYS)),
      10,
    );
  }

  /**
   * Schedule an ARI push for the given property and date range.
   *
   * If a flush is already pending for this property, the timer is reset (debounced)
   * and the date range is coalesced (min startDate, max endDate).
   *
   * @param propertyId - The property scoping key.
   * @param trigger    - Trigger type (for audit/logging only; does not affect dispatch).
   * @param startDate  - Inclusive start date in yyyy-MM-dd format.
   * @param endDate    - Inclusive end date in yyyy-MM-dd format.
   */
  scheduleAriPush(
    propertyId: string,
    trigger: AriPushJobPayload['trigger'],
    startDate: string,
    endDate: string,
  ): void {
    const existing = this.pending.get(propertyId);

    if (existing) {
      // Reset the timer (true debounce behaviour — the window extends on each new event).
      clearTimeout(existing.timer);

      // Coalesce date range: include the widest possible range so all affected
      // dates are covered by the single ARI push.
      const coalescedStart =
        startDate < existing.startDate ? startDate : existing.startDate;
      const coalescedEnd =
        endDate > existing.endDate ? endDate : existing.endDate;

      const timer = this.createTimer(propertyId, existing.trigger, coalescedStart, coalescedEnd);
      this.pending.set(propertyId, {
        timer,
        startDate: coalescedStart,
        endDate: coalescedEnd,
        trigger: existing.trigger, // preserve the first trigger type seen
      });

      this.logger.debug(
        `[AriDebounce] Reset timer for property=${propertyId} ` +
          `range=${coalescedStart}→${coalescedEnd} (new event: ${trigger})`,
      );
    } else {
      // First event for this property in the current window.
      const timer = this.createTimer(propertyId, trigger, startDate, endDate);
      this.pending.set(propertyId, { timer, startDate, endDate, trigger });

      this.logger.debug(
        `[AriDebounce] Scheduled flush for property=${propertyId} ` +
          `range=${startDate}→${endDate} trigger=${trigger} in ${this.debounceMs}ms`,
      );
    }
  }

  /** Build the flush timer for a given property. */
  private createTimer(
    propertyId: string,
    trigger: AriPushJobPayload['trigger'],
    startDate: string,
    endDate: string,
  ): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      void this.flush(propertyId, trigger, startDate, endDate);
    }, this.debounceMs);
  }

  /** Called when the debounce window expires. Enqueues actual ARI jobs. */
  private async flush(
    propertyId: string,
    trigger: AriPushJobPayload['trigger'],
    startDate: string,
    endDate: string,
  ): Promise<void> {
    this.pending.delete(propertyId);

    this.logger.log(
      `[AriDebounce] Flushing ARI push for property=${propertyId} ` +
        `range=${startDate}→${endDate} trigger=${trigger}`,
    );

    try {
      const jobIds = await this.trigger.onAriDataChanged({
        propertyId,
        trigger,
        startDate,
        endDate,
      });

      this.logger.log(
        `[AriDebounce] Enqueued ${jobIds.length} ARI job(s) for property=${propertyId}`,
      );
    } catch (err: any) {
      this.logger.error(
        `[AriDebounce] Failed to enqueue ARI push for property=${propertyId}: ${err.message}`,
      );
    }
  }

  /** Clear all pending timers on graceful shutdown. */
  onModuleDestroy(): void {
    for (const [propertyId, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      this.logger.debug(`[AriDebounce] Cleared pending timer for property=${propertyId} on shutdown`);
    }
    this.pending.clear();
  }

  // ── Introspection helpers (used in tests only) ──────────────

  /** Returns the number of properties with a pending flush (test helper). */
  get pendingCount(): number {
    return this.pending.size;
  }

  /** Returns the coalesced state for a property (test helper). */
  getPendingForProperty(propertyId: string): Omit<PendingFlush, 'timer'> | undefined {
    const entry = this.pending.get(propertyId);
    if (!entry) return undefined;
    const { startDate, endDate, trigger } = entry;
    return { startDate, endDate, trigger };
  }
}
