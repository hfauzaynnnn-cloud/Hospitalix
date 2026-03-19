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
  AgodaClient,
  AgodaInboundReservation,
  AgodaAvailabilityRequest,
  AgodaRateRequest,
  AgodaRestrictionRequest,
} from '../clients/agoda.client';

@Injectable()
export class AgodaAdapter implements ChannelAdapter {
  readonly channelCode = 'AGODA';
  private readonly logger = new Logger(AgodaAdapter.name);

  constructor(private readonly client: AgodaClient) {}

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
      externalId: r.room_id,
      name: r.name,
      maxOccupancy: r.capacity,
    }));
  }

  async fetchRatePlans(credentials: Record<string, unknown>): Promise<ExternalRatePlan[]> {
    const { username, password, hotelId } = this.extractCredentials(credentials);
    const plans = await this.client.fetchRatePlans({ username, password, hotelId });
    return plans.map((p) => ({
      externalId: p.rate_plan_id,
      name: p.description,
      mealPlan: p.board_type,
    }));
  }

  // ── ARI Push: Canonical → Agoda-specific format ────────

  async pushAvailability(payload: InventoryPushPayload): Promise<PushResult> {
    const agdPayload: AgodaAvailabilityRequest = {
      property_id: payload.propertyId,
      inventory: payload.items.map((item) => ({
        room_id: item.externalRoomId,
        dates: this.compactDateRanges(item.dates, 'available').map((d) => ({
          start: d.startDate,
          end: d.endDate,
          allotment: d.value,
        })),
      })),
    };

    const response = await this.client.pushAvailability(
      { username: '', password: '' },
      agdPayload,
    );

    return {
      success: response.status === 200,
      errorMessage: response.message,
      externalReference: response.batch_id,
      rawResponse: response,
    };
  }

  async pushRates(payload: RatePushPayload): Promise<PushResult> {
    const agdPayload: AgodaRateRequest = {
      property_id: payload.propertyId,
      rates: payload.items.map((item) => ({
        room_id: item.externalRoomId,
        rate_plan_id: item.externalRatePlanId,
        dates: item.dates.map((d) => ({
          start: d.date,
          end: d.date,
          price: d.amount,
          currency: d.currency,
        })),
      })),
    };

    const response = await this.client.pushRates(
      { username: '', password: '' },
      agdPayload,
    );

    return {
      success: response.status === 200,
      errorMessage: response.message,
      externalReference: response.batch_id,
      rawResponse: response,
    };
  }

  async pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult> {
    const agdPayload: AgodaRestrictionRequest = {
      property_id: payload.propertyId,
      restrictions: payload.items.map((item) => ({
        room_id: item.externalRoomId,
        rate_plan_id: item.externalRatePlanId,
        dates: item.dates.map((d) => ({
          start: d.date,
          end: d.date,
          closed: d.stopSell,
          cta: d.closedToArrival,
          ctd: d.closedToDeparture,
          min_los: d.minLos,
          max_los: d.maxLos,
        })),
      })),
    };

    const response = await this.client.pushRestrictions(
      { username: '', password: '' },
      agdPayload,
    );

    return {
      success: response.status === 200,
      errorMessage: response.message,
      externalReference: response.batch_id,
      rawResponse: response,
    };
  }

  // ── Inbound: Agoda payload → Canonical ───────────────────

  parseWebhookPayload(rawPayload: unknown): CanonicalReservation {
    const agd = rawPayload as AgodaInboundReservation;

    if (!agd.reservation_id || !agd.guest_details || !agd.stay_information || !agd.check_in_date) {
      throw new Error('Invalid Agoda webhook payload: missing required fields');
    }

    return {
      externalBookingId: agd.reservation_id,
      channelCode: 'AGODA',
      guest: {
        firstName: agd.guest_details.first_name,
        lastName: agd.guest_details.last_name,
        email: agd.guest_details.email,
        phone: agd.guest_details.contact_number,
      },
      rooms: agd.stay_information.map((room) => ({
        externalRoomId: room.room_type_id,
        externalRatePlanId: room.rate_category_id,
        adults: room.occupancy.adult,
        children: room.occupancy.child,
        dailyRates: room.daily_prices.map((dr) => ({
          date: dr.date,
          amount: dr.amount,
          currency: dr.currency,
        })),
      })),
      arrivalDate: agd.check_in_date,
      departureDate: agd.check_out_date,
      totalAmount: agd.payment_summary.total_price,
      currency: agd.payment_summary.currency,
      paymentInfo: agd.upc
        ? {
            cardType: agd.upc.card_type,
            cardNumberMasked: agd.upc.card_number,
            expiryDate: agd.upc.expiration_date,
          }
        : undefined,
    };
  }

  // ── Reservation polling & acknowledgement ─────────────────

  async fetchReservations(
    credentials: Record<string, unknown>,
    _window: DateWindow,
  ): Promise<CanonicalReservation[]> {
    this.logger.log('Polling Agoda reservations (stub)');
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
    // Agoda UPC info is usually embedded in webhook/pull data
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
   * Agoda supports date ranges natively for availability.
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
