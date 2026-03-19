import { Injectable, Logger } from '@nestjs/common';
import {
  ChannelAdapter,
  CapabilityMatrix,
  ExternalRoomType,
  ExternalRatePlan,
  InventoryPushPayload,
  RatePushPayload,
  RestrictionPushPayload,
  PushResult,
  CanonicalReservation,
  DateWindow,
  PaymentInfo,
} from '../interfaces/channel-adapter.interface';

/**
 * FakeChannelAdapter — Sandbox connector for development and testing.
 * Implements the API-level ChannelAdapter interface.
 * Configurable scenarios allow simulating failures, duplicates, etc.
 */
@Injectable()
export class FakeAdapter implements ChannelAdapter {
  readonly channelCode = 'FAKE';
  private readonly logger = new Logger(FakeAdapter.name);

  /** Configurable test scenarios */
  public scenarios: {
    validateFails?: boolean;
    pushFails?: boolean;
    duplicateBooking?: boolean;
    fetchEmpty?: boolean;
    parseThrows?: boolean;
  } = {};

  /** In-memory log of pushes for test assertions */
  public pushLog: Array<{ type: string; payload: unknown; timestamp: Date }> = [];

  async fetchCapabilities(): Promise<CapabilityMatrix> {
    return {
      supportsAvailabilityPush: true,
      supportsRatePush: true,
      supportsRestrictionPush: true,
      supportsBookingWebhook: true,
      supportsBookingPoll: true,
      supportsVirtualCards: true,
      supportsMinLos: true,
      supportsMaxLos: true,
      supportsCta: true,
      supportsCtd: true,
      supportsStopSell: true,
    };
  }

  async validateConnection(
    credentials: Record<string, unknown>,
  ): Promise<{ valid: boolean; error?: string }> {
    if (this.scenarios.validateFails) {
      return { valid: false, error: 'FAKE: Validation failure (simulated)' };
    }
    return { valid: true };
  }

  async fetchRoomTypes(_credentials: Record<string, unknown>): Promise<ExternalRoomType[]> {
    return [
      { externalId: 'FAKE-RT-001', name: 'Beach Villa', maxOccupancy: 2 },
      { externalId: 'FAKE-RT-002', name: 'Water Bungalow', maxOccupancy: 2 },
      { externalId: 'FAKE-RT-003', name: 'Family Villa', maxOccupancy: 4 },
    ];
  }

  async fetchRatePlans(_credentials: Record<string, unknown>): Promise<ExternalRatePlan[]> {
    return [
      { externalId: 'FAKE-RP-001', name: 'Standard Rate' },
      { externalId: 'FAKE-RP-002', name: 'Non-Refundable' },
    ];
  }

  async pushAvailability(payload: InventoryPushPayload): Promise<PushResult> {
    this.pushLog.push({ type: 'availability', payload, timestamp: new Date() });
    if (this.scenarios.pushFails) {
      return { success: false, errorMessage: 'FAKE: Push failure (simulated)' };
    }
    this.logger.log(`[FAKE] Availability push accepted: ${payload.items.length} items`);
    return { success: true };
  }

  async pushRates(payload: RatePushPayload): Promise<PushResult> {
    this.pushLog.push({ type: 'rates', payload, timestamp: new Date() });
    if (this.scenarios.pushFails) {
      return { success: false, errorMessage: 'FAKE: Push failure (simulated)' };
    }
    this.logger.log(`[FAKE] Rate push accepted: ${payload.items.length} items`);
    return { success: true };
  }

  async pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult> {
    this.pushLog.push({ type: 'restrictions', payload, timestamp: new Date() });
    if (this.scenarios.pushFails) {
      return { success: false, errorMessage: 'FAKE: Push failure (simulated)' };
    }
    this.logger.log(`[FAKE] Restriction push accepted: ${payload.items.length} items`);
    return { success: true };
  }

  async fetchReservations(
    _credentials: Record<string, unknown>,
    window: DateWindow,
  ): Promise<CanonicalReservation[]> {
    if (this.scenarios.fetchEmpty) return [];

    const base: CanonicalReservation = {
      externalBookingId: 'FAKE-RES-001',
      channelCode: 'FAKE',
      guest: {
        firstName: 'Test',
        lastName: 'Guest',
        email: 'test@example.com',
        phone: '+1 555 000 0001',
      },
      rooms: [
        {
          externalRoomId: 'FAKE-RT-001',
          externalRatePlanId: 'FAKE-RP-001',
          adults: 2,
          children: 0,
          dailyRates: [
            { date: window.startDate, amount: 450, currency: 'USD' },
          ],
        },
      ],
      arrivalDate: window.startDate,
      departureDate: window.endDate,
      totalAmount: 1350,
      currency: 'USD',
    };

    if (this.scenarios.duplicateBooking) {
      return [base, { ...base }];
    }

    return [base];
  }

  async acknowledgeReservation(
    _credentials: Record<string, unknown>,
    externalId: string,
  ): Promise<void> {
    this.logger.log(`[FAKE] Acknowledgement sent for ${externalId}`);
  }

  parseWebhookPayload(rawPayload: unknown): CanonicalReservation {
    if (this.scenarios.parseThrows) {
      throw new Error('FAKE: Parse failure (simulated)');
    }
    // Expect canonical format directly for the fake adapter
    return rawPayload as CanonicalReservation;
  }

  async fetchPaymentInfo(
    _credentials: Record<string, unknown>,
    _externalId: string,
  ): Promise<PaymentInfo | null> {
    return {
      cardType: 'visa',
      cardNumberMasked: '****1111',
      expiryDate: '12/26',
    };
  }

  /** Reset all scenarios and logs (for test teardown) */
  reset(): void {
    this.scenarios = {};
    this.pushLog = [];
  }
}
