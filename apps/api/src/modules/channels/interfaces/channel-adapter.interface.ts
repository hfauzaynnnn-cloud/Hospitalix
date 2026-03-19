// =============================================================
// Abstract OTA Connector Interface / Contracts
// =============================================================

export interface CapabilityMatrix {
  supportsAvailabilityPush: boolean;
  supportsRatePush: boolean;
  supportsRestrictionPush: boolean;
  supportsBookingWebhook: boolean;
  supportsBookingPoll: boolean;
  supportsVirtualCards: boolean;
  supportsMinLos: boolean;
  supportsMaxLos: boolean;
  supportsCta: boolean;
  supportsCtd: boolean;
  supportsStopSell: boolean;
}

export interface ExternalRoomType {
  externalId: string;
  name: string;
  maxOccupancy?: number;
}

export interface ExternalRatePlan {
  externalId: string;
  name: string;
  mealPlan?: string;
}

export interface InventoryPushPayload {
  channelId: string;
  propertyId: string;
  items: Array<{
    externalRoomId: string;
    dates: Array<{
      date: string;
      available: number;
    }>;
  }>;
}

export interface RatePushPayload {
  channelId: string;
  propertyId: string;
  items: Array<{
    externalRoomId: string;
    externalRatePlanId: string;
    dates: Array<{
      date: string;
      amount: number;
      currency: string;
    }>;
  }>;
}

export interface RestrictionPushPayload {
  channelId: string;
  propertyId: string;
  items: Array<{
    externalRoomId: string;
    externalRatePlanId?: string;
    dates: Array<{
      date: string;
      stopSell: boolean;
      closedToArrival: boolean;
      closedToDeparture: boolean;
      minLos?: number;
      maxLos?: number;
    }>;
  }>;
}

export interface PushResult {
  success: boolean;
  errorMessage?: string;
  externalReference?: string;
  rawResponse?: unknown;
}

export interface CanonicalReservation {
  externalBookingId: string;
  channelCode: string;
  guest: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
  };
  rooms: Array<{
    externalRoomId: string;
    externalRatePlanId?: string;
    adults: number;
    children: number;
    dailyRates: Array<{
      date: string;
      amount: number;
      currency: string;
    }>;
  }>;
  arrivalDate: string;
  departureDate: string;
  totalAmount: number;
  currency: string;
  paymentInfo?: {
    cardType?: string;
    cardNumberMasked?: string;
    expiryDate?: string;
  };
}

export interface DateWindow {
  startDate: string;
  endDate: string;
}

export interface PaymentInfo {
  cardType?: string;
  cardNumberMasked?: string;
  expiryDate?: string;
  tokenReference?: string;
}

/**
 * Abstract OTA Channel Adapter contract.
 * Each specific OTA (Booking.com, Expedia, etc.) must implement this interface.
 * The channel manager core orchestrates calls through this contract.
 */
export interface ChannelAdapter {
  readonly channelCode: string;

  /** Discover what features this OTA supports */
  fetchCapabilities(): Promise<CapabilityMatrix>;

  /** Validate that stored credentials can connect to the OTA */
  validateConnection(credentials: Record<string, unknown>): Promise<{ valid: boolean; error?: string }>;

  /** Pull all active room types from the OTA extranet */
  fetchRoomTypes(credentials: Record<string, unknown>): Promise<ExternalRoomType[]>;

  /** Pull all active rate plans from the OTA extranet */
  fetchRatePlans(credentials: Record<string, unknown>): Promise<ExternalRatePlan[]>;

  /** Push inventory/availability to the OTA */
  pushAvailability(payload: InventoryPushPayload): Promise<PushResult>;

  /** Push rate amounts to the OTA */
  pushRates(payload: RatePushPayload): Promise<PushResult>;

  /** Push restrictions (stop-sell, CTA, CTD, LOS) to the OTA */
  pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult>;

  /** Poll reservations from the OTA (fallback if webhook fails) */
  fetchReservations(credentials: Record<string, unknown>, window: DateWindow): Promise<CanonicalReservation[]>;

  /** Acknowledge an imported reservation to stop resending */
  acknowledgeReservation(credentials: Record<string, unknown>, externalId: string): Promise<void>;

  /** Parse a raw webhook payload into canonical reservation format */
  parseWebhookPayload(rawPayload: unknown): CanonicalReservation;

  /** Fetch payment/VCC info for a booking if available */
  fetchPaymentInfo(credentials: Record<string, unknown>, externalId: string): Promise<PaymentInfo | null>;
}
