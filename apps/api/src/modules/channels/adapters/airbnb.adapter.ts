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
  AirbnbClient,
  AirbnbInboundReservation,
  AirbnbAvailabilityRequest,
  AirbnbRateRequest,
  AirbnbRestrictionRequest,
} from '../clients/airbnb.client';

@Injectable()
export class AirbnbAdapter implements ChannelAdapter {
  readonly channelCode = 'AIRBNB';
  private readonly logger = new Logger(AirbnbAdapter.name);

  constructor(private readonly client: AirbnbClient) {}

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
      maxOccupancy: r.person_capacity,
    }));
  }

  async fetchRatePlans(credentials: Record<string, unknown>): Promise<ExternalRatePlan[]> {
    const { username, password, hotelId } = this.extractCredentials(credentials);
    const plans = await this.client.fetchRatePlans({ username, password, hotelId });
    return plans.map((p) => ({
      externalId: p.id,
      name: p.name,
      mealPlan: undefined, // Airbnb generally doesn't manage meal plans natively per rate
    }));
  }

  // ── ARI Push: Canonical → Airbnb-specific format ────────

  async pushAvailability(payload: InventoryPushPayload): Promise<PushResult> {
    const airbnbPayload: AirbnbAvailabilityRequest = {
      listing_id: payload.propertyId, // Generally mapping property mapping/listing
      availability_updates: payload.items.map((item) => ({
        listing_id: item.externalRoomId,
        dates: this.compactDateRanges(item.dates, 'available').flatMap((d) => 
          // Airbnb often wants individual days, or day ranges depending on API version.
          // Using start/end mapping to individual boolean here for demonstration of boolean conversion assumption
          // Or just mapping standard array wrapper where value > 0 means available.
          [{ date: d.startDate, available: d.value > 0 }]
        ),
      })),
    };

    const response = await this.client.pushAvailability(
      { username: '', password: '' },
      airbnbPayload,
    );

    return {
      success: response.success,
      errorMessage: response.message,
      externalReference: response.sync_id,
      rawResponse: response,
    };
  }

  async pushRates(payload: RatePushPayload): Promise<PushResult> {
    const airbnbPayload: AirbnbRateRequest = {
      listing_id: payload.propertyId,
      rate_updates: payload.items.map((item) => ({
        listing_id: item.externalRoomId, // mapped to external room/listing
        dates: item.dates.map((d) => ({
          date: d.date,
          price: d.amount,
          currency: d.currency,
        })),
      })),
    };

    const response = await this.client.pushRates(
      { username: '', password: '' },
      airbnbPayload,
    );

    return {
      success: response.success,
      errorMessage: response.message,
      externalReference: response.sync_id,
      rawResponse: response,
    };
  }

  async pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult> {
    const airbnbPayload: AirbnbRestrictionRequest = {
      listing_id: payload.propertyId,
      restriction_updates: payload.items.map((item) => ({
        listing_id: item.externalRoomId,
        dates: item.dates.map((d) => ({
          date: d.date,
          closed_to_arrival: d.closedToArrival,
          closed_to_departure: d.closedToDeparture,
          min_nights: d.minLos,
          max_nights: d.maxLos,
        })),
      })),
    };

    const response = await this.client.pushRestrictions(
      { username: '', password: '' },
      airbnbPayload,
    );

    return {
      success: response.success,
      errorMessage: response.message,
      externalReference: response.sync_id,
      rawResponse: response,
    };
  }

  // ── Inbound: Airbnb payload → Canonical ───────────────────

  parseWebhookPayload(rawPayload: unknown): CanonicalReservation {
    const airbnb = rawPayload as AirbnbInboundReservation;

    if (!airbnb.reservation_code || !airbnb.guest || !airbnb.details || !airbnb.details.start_date) {
      throw new Error('Invalid Airbnb webhook payload: missing required fields');
    }

    // Airbnb reservation shapes represent 1 listing = 1 room booked conceptually.
    return {
      externalBookingId: airbnb.reservation_code,
      channelCode: 'AIRBNB',
      guest: {
        firstName: airbnb.guest.first_name,
        lastName: airbnb.guest.last_name,
        email: airbnb.guest.email,
        phone: airbnb.guest.phone,
      },
      rooms: [
        {
          externalRoomId: airbnb.listing_id, // For a typical Airbnb model mapping
          externalRatePlanId: undefined, // Usually no rate plan concept in Airbnb payload
          adults: airbnb.details.number_of_adults,
          children: airbnb.details.number_of_children,
          dailyRates: airbnb.pricing_expected.nightly_rates.map((dr) => ({
            date: dr.date,
            amount: dr.amount,
            currency: airbnb.pricing_expected.currency,
          })),
        },
      ],
      arrivalDate: airbnb.details.start_date,
      departureDate: airbnb.details.end_date,
      totalAmount: airbnb.pricing_expected.host_payout_amount,
      currency: airbnb.pricing_expected.currency,
      paymentInfo: airbnb.virtual_card
        ? {
            cardType: airbnb.virtual_card.cardType,
            cardNumberMasked: airbnb.virtual_card.cardNumber,
            expiryDate: airbnb.virtual_card.expiryDate,
          }
        : undefined,
    };
  }

  // ── Reservation polling & acknowledgement ─────────────────

  async fetchReservations(
    credentials: Record<string, unknown>,
    _window: DateWindow,
  ): Promise<CanonicalReservation[]> {
    this.logger.log('Polling Airbnb reservations (stub)');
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
   * Stub compacter - maps array inputs 
   */
  private compactDateRanges(
    dates: Array<any>,
    valueKey: string,
  ): Array<{ startDate: string; endDate: string; value: number }> {
    return dates.map((d) => ({
      startDate: d.date,
      endDate: d.date,
      value: d[valueKey] ?? d.value ?? d.available,
    }));
  }
}
