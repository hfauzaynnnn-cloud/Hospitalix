/**
 * Channel Manager Background Job Types & Constants
 */

export const CHANNEL_QUEUE = 'channel-sync' as const;

// ── Job names ───────────────────────────────────────────────
export const CHANNEL_JOB_NAMES = {
  ARI_PUSH: 'channel.ari-push',
  BOOKING_POLL: 'channel.booking-poll',
  RESERVATION_ACK: 'channel.reservation-ack',
} as const;

// ── Retry / backoff config ──────────────────────────────────
export const CHANNEL_JOB_DEFAULTS = {
  MAX_ATTEMPTS: 5,
  BACKOFF_TYPE: 'exponential' as const,
  BACKOFF_DELAY_MS: 5_000,
  RATE_LIMIT_MAX: 10,
  RATE_LIMIT_DURATION_MS: 60_000,
};

// ── Job payload interfaces ──────────────────────────────────

export interface AriPushJobPayload {
  channelId: string;
  propertyId: string;
  channelCode: string;
  startDate: string;
  endDate: string;
  trigger: 'rate_change' | 'availability_change' | 'restriction_change' | 'manual';
  syncLogId?: string;
}

export interface BookingPollJobPayload {
  channelId: string;
  propertyId: string;
  channelCode: string;
  credentials: Record<string, unknown>;
  windowStartDate: string;
  windowEndDate: string;
  syncLogId?: string;
}

export interface ReservationAckJobPayload {
  channelId: string;
  propertyId: string;
  channelCode: string;
  externalBookingId: string;
  credentials: Record<string, unknown>;
  syncLogId?: string;
}
