// ============================================================
// Channel Adapter Interface — all OTA connectors must implement
// ============================================================

export interface ChannelCredentials {
  type: 'api_key' | 'oauth2' | 'xml_credentials';
  apiKey?: string;
  apiSecret?: string;
  username?: string;
  password?: string;
  hotelId?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: string;
  extra?: Record<string, string>;
}

export interface ConnectionResult {
  success: boolean;
  message: string;
  externalPropertyId?: string;
}

export interface ValidationResult {
  valid: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export interface CapabilityMatrix {
  supports_push_ari: boolean;
  supports_pull_bookings: boolean;
  supports_reservation_ack: boolean;
  supports_confirmation_number_push: boolean;
  supports_virtual_cards: boolean;
  supports_min_max_los: boolean;
  supports_cta_ctd: boolean;
  supports_webhooks: boolean;
  supports_polling_only: boolean;
  supports_message_sync: boolean;
  supports_payment_sync: boolean;
  supports_promotions?: boolean;
  supports_content_sync?: boolean;
}

export interface HealthStatus {
  healthy: boolean;
  latencyMs?: number;
  lastChecked: Date;
  message?: string;
}

export interface ExternalPropertyData {
  externalPropertyId: string;
  name: string;
  address?: string;
  extra?: Record<string, unknown>;
}

export interface ExternalRoomType {
  externalId: string;
  name: string;
  maxOccupancy?: number;
  description?: string;
}

export interface ExternalRatePlan {
  externalId: string;
  name: string;
  mealPlan?: string;
  pricingModel?: 'per_room' | 'per_person' | 'per_occupancy';
}

export interface DateWindow {
  from: Date;
  to: Date;
}

export interface InventoryPushPayload {
  roomTypeMappings: Array<{
    externalRoomTypeId: string;
    dates: Array<{ date: string; available: number }>;
  }>;
}

export interface RatePushPayload {
  entries: Array<{
    externalRoomTypeId: string;
    externalRatePlanId: string;
    dates: Array<{
      date: string;
      ratePerNight: number;
      currency: string;
      adults?: number;
    }>;
  }>;
}

export interface RestrictionPushPayload {
  entries: Array<{
    externalRoomTypeId: string;
    externalRatePlanId?: string;
    dates: Array<{
      date: string;
      stopSell?: boolean;
      cta?: boolean;
      ctd?: boolean;
      minLos?: number;
      maxLos?: number;
    }>;
  }>;
}

export interface PushResult {
  success: boolean;
  errorCount: number;
  errors?: Array<{ code: string; message: string }>;
}

export interface CanonicalGuest {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  nationality?: string;
}

export interface VirtualCardInfo {
  cardNumber: string;
  expiryMonth: string;
  expiryYear: string;
  cvv?: string;
  cardholder?: string;
  amount?: number;
  currency?: string;
}

export interface CanonicalFinancials {
  totalAmount: number;
  currency: string;
  taxAmount?: number;
  commissionAmount?: number;
  collectionModel: 'hotel_collect' | 'channel_collect';
  paymentMethod?: string;
  virtualCard?: VirtualCardInfo;
}

export interface CanonicalDailyRate {
  date: string;
  rate: number;
  currency: string;
}

export interface CanonicalReservationRoom {
  externalRoomTypeId: string;
  externalRatePlanId?: string;
  adults: number;
  children: number;
  dailyRates: CanonicalDailyRate[];
  boardType?: string;
}

export interface CanonicalReservation {
  idempotencyKey: string;
  externalReservationId: string;
  externalPropertyId: string;
  channelCode: string;
  status: 'new' | 'modification' | 'cancellation' | 'no_show';
  arrivalDate: string;
  departureDate: string;
  nights: number;
  rooms: CanonicalReservationRoom[];
  guest: CanonicalGuest;
  financials: CanonicalFinancials;
  bookedAt: string;
  modifiedAt?: string;
  cancelledAt?: string;
  specialRequests?: string;
  rawPayload: Record<string, unknown>;
}

export interface CanonicalModification extends CanonicalReservation {
  previousArrivalDate?: string;
  previousDepartureDate?: string;
  modificationDiff?: Record<string, { old: unknown; new: unknown }>;
}

export interface CanonicalCancellation {
  externalReservationId: string;
  externalPropertyId: string;
  channelCode: string;
  cancelledAt: string;
  cancellationReason?: string;
  rawPayload: Record<string, unknown>;
}

export interface ChannelMessage {
  externalMessageId: string;
  reservationId?: string;
  from: string;
  body: string;
  sentAt: string;
}

export interface PaymentInfo {
  type: 'virtual_card' | 'direct_debit' | 'channel_collect';
  virtualCard?: VirtualCardInfo;
  amount?: number;
  currency?: string;
}

export interface RetryResult {
  success: boolean;
  message: string;
}

export interface ReconciliationResult {
  missingBookings: number;
  duplicatesDetected: number;
  staleAri: number;
  conflictsFound: number;
  autoResolved: number;
  manualReviewRequired: number;
  details: Array<{ type: string; description: string; severity: 'low' | 'medium' | 'high' }>;
}

// ============================================================
// Core Channel Adapter Interface
// ============================================================

export interface ChannelAdapter {
  readonly channelCode: string;

  // Connection lifecycle
  connect(connectionId: string, credentials: ChannelCredentials): Promise<ConnectionResult>;
  disconnect(connectionId: string): Promise<void>;
  validateCredentials(credentials: ChannelCredentials): Promise<ValidationResult>;
  fetchCapabilities(connectionId: string): Promise<CapabilityMatrix>;
  healthCheck(connectionId: string): Promise<HealthStatus>;

  // Mapping data fetch
  fetchPropertyMappings(connectionId: string): Promise<ExternalPropertyData>;
  fetchRoomTypeMappings(connectionId: string): Promise<ExternalRoomType[]>;
  fetchRatePlanMappings(connectionId: string): Promise<ExternalRatePlan[]>;

  // Outbound (PMS → OTA)
  pushInventory(connectionId: string, payload: InventoryPushPayload): Promise<PushResult>;
  pushRates(connectionId: string, payload: RatePushPayload): Promise<PushResult>;
  pushRestrictions(connectionId: string, payload: RestrictionPushPayload): Promise<PushResult>;

  // Inbound (OTA → PMS)
  fetchReservations(connectionId: string, window: DateWindow): Promise<CanonicalReservation[]>;
  fetchModifications(connectionId: string, window: DateWindow): Promise<CanonicalModification[]>;
  fetchCancellations(connectionId: string, window: DateWindow): Promise<CanonicalCancellation[]>;
  acknowledgeReservation(connectionId: string, externalId: string): Promise<void>;
  pushConfirmationNumber(connectionId: string, externalId: string, confirmationNumber: string): Promise<void>;

  // Payment
  fetchPaymentInfo(connectionId: string, externalReservationId: string): Promise<PaymentInfo | null>;

  // Messaging
  fetchMessages(connectionId: string, externalReservationId: string): Promise<ChannelMessage[]>;

  // Recovery
  retryFailedPayload(connectionId: string, errorId: string): Promise<RetryResult>;
  reconcileState(connectionId: string, dateRange: DateWindow): Promise<ReconciliationResult>;
}
