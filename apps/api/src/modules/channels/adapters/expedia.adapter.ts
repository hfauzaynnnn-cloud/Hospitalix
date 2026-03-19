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
import {
  ExpediaClient,
  ExpediaInboundReservation,
  ExpediaAvailabilityRequest,
  ExpediaRateRequest,
  ExpediaRestrictionRequest,
} from '../clients/expedia.client';

@Injectable()
export class ExpediaAdapter implements ChannelAdapter {
  readonly channelCode = 'EXPEDIA';
  private readonly logger = new Logger(ExpediaAdapter.name);

  constructor(private readonly client: ExpediaClient) {}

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
    const { username, password, hotelId } = this.extractCredentials(credentials);
    return this.client.validateCredentials({ username, password, hotelId });
  }

  async fetchRoomTypes(credentials: Record<string, unknown>): Promise<ExternalRoomType[]> {
    const { username, password, hotelId } = this.extractCredentials(credentials);
    const rooms = await this.client.fetchRoomTypes({ username, password, hotelId });
    return rooms.map((r) => ({
      externalId: r.id,
      name: r.name,
      maxOccupancy: r.maxAdults,
    }));
  }

  async fetchRatePlans(credentials: Record<string, unknown>): Promise<ExternalRatePlan[]> {
    const { username, password, hotelId } = this.extractCredentials(credentials);
    const plans = await this.client.fetchRatePlans({ username, password, hotelId });
    return plans.map((p) => ({
      externalId: p.id,
      name: p.name,
      mealPlan: p.boardBasis,
    }));
  }

  // ── ARI Push: Canonical → Expedia-specific format ────────

  async pushAvailability(payload: InventoryPushPayload): Promise<PushResult> {
    const expPayload: ExpediaAvailabilityRequest = {
      propertyId: payload.propertyId,
      roomTypes: payload.items.map((item) => ({
        roomId: item.externalRoomId,
        updates: this.compactDateRanges(item.dates, 'available').map((d) => ({
          dateRange: { start: d.startDate, end: d.endDate },
          inventory: d.value,
        })),
      })),
    };

    const response = await this.client.pushAvailability(
      { username: '', password: '' },
      expPayload,
    );

    return {
      success: response.success,
      errorMessage: response.errorMessage,
      externalReference: response.referenceId,
      rawResponse: response,
    };
  }

  async pushRates(payload: RatePushPayload): Promise<PushResult> {
    const expPayload: ExpediaRateRequest = {
      propertyId: payload.propertyId,
      rates: payload.items.map((item) => ({
        roomId: item.externalRoomId,
        ratePlanId: item.externalRatePlanId,
        updates: item.dates.map((d) => ({
          dateRange: { start: d.date, end: d.date },
          amount: d.amount,
          currency: d.currency,
        })),
      })),
    };

    const response = await this.client.pushRates(
      { username: '', password: '' },
      expPayload,
    );

    return {
      success: response.success,
      errorMessage: response.errorMessage,
      externalReference: response.referenceId,
      rawResponse: response,
    };
  }

  async pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult> {
    const expPayload: ExpediaRestrictionRequest = {
      propertyId: payload.propertyId,
      restrictions: payload.items.map((item) => ({
        roomId: item.externalRoomId,
        ratePlanId: item.externalRatePlanId,
        updates: item.dates.map((d) => ({
          dateRange: { start: d.date, end: d.date },
          stopSell: d.stopSell,
          closedToArrival: d.closedToArrival,
          closedToDeparture: d.closedToDeparture,
          minLos: d.minLos,
          maxLos: d.maxLos,
        })),
      })),
    };

    const response = await this.client.pushRestrictions(
      { username: '', password: '' },
      expPayload,
    );

    return {
      success: response.success,
      errorMessage: response.errorMessage,
      externalReference: response.referenceId,
      rawResponse: response,
    };
  }

  // ── Inbound: Expedia payload → Canonical ───────────────────

  parseWebhookPayload(rawPayload: unknown): CanonicalReservation {
    const exp = rawPayload as ExpediaInboundReservation;

    if (!exp.booking_id || !exp.customer || !exp.room_stays || !exp.dates) {
      throw new Error('Invalid Expedia webhook payload: missing required fields');
    }

    return {
      externalBookingId: exp.booking_id,
      channelCode: 'EXPEDIA',
      guest: {
        firstName: exp.customer.given_name,
        lastName: exp.customer.surname,
        email: exp.customer.email_address,
        phone: exp.customer.phone_number,
      },
      rooms: exp.room_stays.map((room) => ({
        externalRoomId: room.room_id,
        externalRatePlanId: room.rate_plan_id,
        adults: room.guests.adults,
        children: room.guests.children,
        dailyRates: room.nightly_rates.map((dr) => ({
          date: dr.date,
          amount: parseFloat(dr.price),
          currency: dr.currencyCode,
        })),
      })),
      arrivalDate: exp.dates.arrival,
      departureDate: exp.dates.departure,
      totalAmount: parseFloat(exp.pricing.total),
      currency: exp.pricing.currencyCode,
      paymentInfo: exp.virtual_credit_card
        ? {
            cardType: exp.virtual_credit_card.type,
            cardNumberMasked: exp.virtual_credit_card.numberMasked,
            expiryDate: exp.virtual_credit_card.expiration,
          }
        : undefined,
    };
  }

  // ── Reservation polling & acknowledgement ─────────────────

  async fetchReservations(
    credentials: Record<string, unknown>,
    _window: DateWindow,
  ): Promise<CanonicalReservation[]> {
    this.logger.log('Polling Expedia reservations (stub)');
    return [];
  }

  async acknowledgeReservation(
    credentials: Record<string, unknown>,
    externalId: string,
  ): Promise<void> {
    const { username, password } = this.extractCredentials(credentials);
    await this.client.acknowledgeReservation({ username, password }, externalId);
  }

  async fetchPaymentInfo(
    _credentials: Record<string, unknown>,
    _externalId: string,
  ): Promise<PaymentInfo | null> {
    // Expedia VCC info is usually embedded in webhook/pull data
    return null;
  }

  // ── Helpers ───────────────────────────────────────────────

  private extractCredentials(credentials: Record<string, unknown>) {
    return {
      username: (credentials.username as string) ?? '',
      password: (credentials.password as string) ?? '',
      hotelId: (credentials.hotelId as string) ?? '',
    };
  }

  /**
   * Expedia supports date ranges natively for availability.
   * Simple stub that combines consecutive days if identical.
   */
  private compactDateRanges(
    dates: Array<any>,
    valueKey: string,
  ): Array<{ startDate: string; endDate: string; value: number }> {
    // Basic implementation: 1 by 1. A robust version would merge continuous dates
    return dates.map((d) => ({
      startDate: d.date,
      endDate: d.date,
      value: d[valueKey] ?? d.value ?? d.available,
    }));
  }
}
