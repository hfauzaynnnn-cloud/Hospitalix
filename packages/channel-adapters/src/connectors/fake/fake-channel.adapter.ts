import { Injectable, Logger } from '@nestjs/common';
import {
  ChannelAdapter,
  ChannelCredentials,
  ConnectionResult,
  ValidationResult,
  CapabilityMatrix,
  HealthStatus,
  ExternalPropertyData,
  ExternalRoomType,
  ExternalRatePlan,
  DateWindow,
  InventoryPushPayload,
  RatePushPayload,
  RestrictionPushPayload,
  PushResult,
  CanonicalReservation,
  CanonicalModification,
  CanonicalCancellation,
  PaymentInfo,
  ChannelMessage,
  RetryResult,
  ReconciliationResult,
} from '../../interfaces/channel-adapter.interface';

/**
 * FakeChannelAdapter — Sandbox connector for development and testing.
 * Simulates all channel scenarios without real OTA API calls.
 * Use this in CI, integration tests, and dev mode.
 */
@Injectable()
export class FakeChannelAdapter implements ChannelAdapter {
  readonly channelCode = 'FAKE';
  private readonly logger = new Logger(FakeChannelAdapter.name);

  // Configurable scenarios for testing
  public scenarios: {
    validateFails?: boolean;
    pushFails?: boolean;
    duplicateBooking?: boolean;
    staleAri?: boolean;
    missingPaymentInfo?: boolean;
    credentialsRevoked?: boolean;
  } = {};

  async connect(connectionId: string, credentials: ChannelCredentials): Promise<ConnectionResult> {
    if (this.scenarios.credentialsRevoked) {
      return { success: false, message: 'FAKE: Credentials revoked (simulated error)' };
    }
    return { success: true, message: 'FAKE: Connected', externalPropertyId: 'FAKE-PROP-001' };
  }

  async disconnect(connectionId: string): Promise<void> {
    this.logger.log(`[FAKE] ${connectionId} disconnected`);
  }

  async validateCredentials(credentials: ChannelCredentials): Promise<ValidationResult> {
    if (this.scenarios.validateFails) {
      return { valid: false, message: 'FAKE: Validation failure (simulated)' };
    }
    return { valid: true, message: 'FAKE: Credentials valid' };
  }

  async fetchCapabilities(connectionId: string): Promise<CapabilityMatrix> {
    return {
      supports_push_ari: true, supports_pull_bookings: true, supports_reservation_ack: true,
      supports_confirmation_number_push: true, supports_virtual_cards: true, supports_min_max_los: true,
      supports_cta_ctd: true, supports_webhooks: true, supports_polling_only: false,
      supports_message_sync: true, supports_payment_sync: true, supports_promotions: true,
    };
  }

  async healthCheck(connectionId: string): Promise<HealthStatus> {
    return { healthy: true, latencyMs: 5, lastChecked: new Date(), message: 'FAKE: Healthy' };
  }

  async fetchPropertyMappings(connectionId: string): Promise<ExternalPropertyData> {
    return { externalPropertyId: 'FAKE-PROP-001', name: 'Fake OTA Property', address: '123 Fake St' };
  }

  async fetchRoomTypeMappings(connectionId: string): Promise<ExternalRoomType[]> {
    return [
      { externalId: 'FAKE-RT-001', name: 'Beach Villa', maxOccupancy: 2 },
      { externalId: 'FAKE-RT-002', name: 'Water Bungalow', maxOccupancy: 2 },
      { externalId: 'FAKE-RT-003', name: 'Family Villa', maxOccupancy: 4 },
    ];
  }

  async fetchRatePlanMappings(connectionId: string): Promise<ExternalRatePlan[]> {
    return [
      { externalId: 'FAKE-RP-001', name: 'Standard Rate', pricingModel: 'per_room' },
      { externalId: 'FAKE-RP-002', name: 'Non-Refundable', pricingModel: 'per_room' },
    ];
  }

  async pushInventory(connectionId: string, payload: InventoryPushPayload): Promise<PushResult> {
    if (this.scenarios.pushFails) {
      return { success: false, errorCount: payload.roomTypeMappings.length, errors: [{ code: 'FAKE_PUSH_FAIL', message: 'Simulated push failure' }] };
    }
    this.logger.log(`[FAKE] Inventory push accepted: ${JSON.stringify(payload)}`);
    return { success: true, errorCount: 0 };
  }

  async pushRates(connectionId: string, payload: RatePushPayload): Promise<PushResult> {
    if (this.scenarios.pushFails) return { success: false, errorCount: 1, errors: [{ code: 'FAKE_PUSH_FAIL', message: 'Simulated' }] };
    this.logger.log(`[FAKE] Rate push accepted: ${payload.entries.length} entries`);
    return { success: true, errorCount: 0 };
  }

  async pushRestrictions(connectionId: string, payload: RestrictionPushPayload): Promise<PushResult> {
    this.logger.log(`[FAKE] Restriction push accepted`);
    return { success: true, errorCount: 0 };
  }

  async fetchReservations(connectionId: string, window: DateWindow): Promise<CanonicalReservation[]> {
    const baseReservation: CanonicalReservation = {
      idempotencyKey: `FAKE:FAKE-RES-001`,
      externalReservationId: 'FAKE-RES-001',
      externalPropertyId: 'FAKE-PROP-001',
      channelCode: 'FAKE',
      status: 'new',
      arrivalDate: window.from.toISOString().split('T')[0],
      departureDate: new Date(window.from.getTime() + 3 * 86400000).toISOString().split('T')[0],
      nights: 3,
      rooms: [{
        externalRoomTypeId: 'FAKE-RT-001',
        externalRatePlanId: 'FAKE-RP-001',
        adults: 2,
        children: 0,
        dailyRates: [
          { date: window.from.toISOString().split('T')[0], rate: 450, currency: 'USD' },
        ],
      }],
      guest: { firstName: 'Test', lastName: 'Guest', email: 'test@example.com', phone: '+1 555 000 0001' },
      financials: { totalAmount: 1350, currency: 'USD', collectionModel: 'hotel_collect' },
      bookedAt: new Date().toISOString(),
      rawPayload: { source: 'fake_adapter', scenario: 'happy_path' },
    };

    if (this.scenarios.duplicateBooking) {
      return [baseReservation, { ...baseReservation }]; // Same reservation twice — idempotency test
    }

    return [baseReservation];
  }

  async fetchModifications(connectionId: string, window: DateWindow): Promise<CanonicalModification[]> {
    return [];
  }

  async fetchCancellations(connectionId: string, window: DateWindow): Promise<CanonicalCancellation[]> {
    return [];
  }

  async acknowledgeReservation(connectionId: string, externalId: string): Promise<void> {
    this.logger.log(`[FAKE] Acknowledgement sent for ${externalId}`);
  }

  async pushConfirmationNumber(connectionId: string, externalId: string, confirmationNumber: string): Promise<void> {
    this.logger.log(`[FAKE] Confirmation number ${confirmationNumber} pushed for ${externalId}`);
  }

  async fetchPaymentInfo(connectionId: string, externalReservationId: string): Promise<PaymentInfo | null> {
    if (this.scenarios.missingPaymentInfo) return null;
    return {
      type: 'virtual_card',
      virtualCard: {
        cardNumber: '4111111111111111',
        expiryMonth: '12',
        expiryYear: '2026',
        cvv: '123',
        cardholder: 'Fake Guest',
        amount: 1350,
        currency: 'USD',
      },
    };
  }

  async fetchMessages(connectionId: string, externalReservationId: string): Promise<ChannelMessage[]> {
    return [{ externalMessageId: 'FAKE-MSG-001', reservationId: externalReservationId, from: 'guest', body: 'Can we have early check-in?', sentAt: new Date().toISOString() }];
  }

  async retryFailedPayload(connectionId: string, errorId: string): Promise<RetryResult> {
    return { success: true, message: `[FAKE] Retried ${errorId} successfully` };
  }

  async reconcileState(connectionId: string, dateRange: DateWindow): Promise<ReconciliationResult> {
    return {
      missingBookings: this.scenarios.staleAri ? 1 : 0,
      duplicatesDetected: 0,
      staleAri: this.scenarios.staleAri ? 3 : 0,
      conflictsFound: 0,
      autoResolved: this.scenarios.staleAri ? 3 : 0,
      manualReviewRequired: this.scenarios.staleAri ? 1 : 0,
      details: this.scenarios.staleAri
        ? [{ type: 'stale_ari', description: 'ARI out of sync for 3 dates', severity: 'medium' }]
        : [],
    };
  }
}
