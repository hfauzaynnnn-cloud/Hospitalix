export interface ReconciliationSummary {
  channelId: string;
  staleAriSyncs: { isStale: boolean; lastSyncAt: Date | null; hoursSinceLastSync: number | null };
  failedSyncLogsCount: number;
  failedPayloadsCount: number;
  duplicatePayloadsCount: number;
  missingBookingsCount: number;
  unacknowledgedReservationsCount: number;
  unmappedRoomsCount: number;
  unmappedRatePlansCount: number;
  isHealthy: boolean;
}

export interface ReplayResult {
  syncLogsRequeued: number;
  payloadsRequeued: number;
  deadLetterJobsRequeued: number;
}
