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
  BookingComClient,
  BookingComInboundReservation,
  BookingComAvailabilityRequest,
  BookingComRateRequest,
  BookingComRestrictionRequest,
} from '../clients/booking-com.client';

@Injectable()
export class BookingComAdapter implements ChannelAdapter {
  readonly channelCode = 'BOOKING_COM';
  private readonly logger = new Logger(BookingComAdapter.name);

  constructor(private readonly client: BookingComClient) {}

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
      externalId: r.roomId,
      name: r.roomName,
      maxOccupancy: r.maxOccupancy,
    }));
  }

  async fetchRatePlans(credentials: Record<string, unknown>): Promise<ExternalRatePlan[]> {
    const { username, password, hotelId } = this.extractCredentials(credentials);
    const plans = await this.client.fetchRatePlans({ username, password, hotelId });
    return plans.map((p) => ({
      externalId: p.ratePlanId,
      name: p.ratePlanName,
      mealPlan: p.mealPlan,
    }));
  }

  // ── ARI Push: Canonical → Booking.com-specific format ─────

  async pushAvailability(payload: InventoryPushPayload): Promise<PushResult> {
    const bdcPayload: BookingComAvailabilityRequest = {
      hotelId: payload.propertyId,
      rooms: payload.items.map((item) => ({
        roomId: item.externalRoomId,
        dateRanges: this.compactDateRanges(
          item.dates.map((d) => ({ ...d, value: d.available })),
          'availability',
        ),
      })),
    };

    const response = await this.client.pushAvailability(
      { username: '', password: '' },
      bdcPayload,
    );

    return {
      success: response.success,
      errorMessage: response.errorMessage,
      externalReference: response.transactionId,
      rawResponse: response,
    };
  }

  async pushRates(payload: RatePushPayload): Promise<PushResult> {
    const bdcPayload: BookingComRateRequest = {
      hotelId: payload.propertyId,
      rates: payload.items.map((item) => ({
        roomId: item.externalRoomId,
        ratePlanId: item.externalRatePlanId,
        dateRanges: item.dates.map((d) => ({
          startDate: d.date,
          endDate: d.date,
          amountBeforeTax: d.amount,
          currencyCode: d.currency,
        })),
      })),
    };

    const response = await this.client.pushRates(
      { username: '', password: '' },
      bdcPayload,
    );

    return {
      success: response.success,
      errorMessage: response.errorMessage,
      externalReference: response.transactionId,
      rawResponse: response,
    };
  }

  async pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult> {
    const bdcPayload: BookingComRestrictionRequest = {
      hotelId: payload.propertyId,
      restrictions: payload.items.map((item) => ({
        roomId: item.externalRoomId,
        ratePlanId: item.externalRatePlanId,
        dateRanges: item.dates.map((d) => ({
          startDate: d.date,
          endDate: d.date,
          stopSell: d.stopSell,
          closedToArrival: d.closedToArrival,
          closedToDeparture: d.closedToDeparture,
          minLengthOfStay: d.minLos,
          maxLengthOfStay: d.maxLos,
        })),
      })),
    };

    const response = await this.client.pushRestrictions(
      { username: '', password: '' },
      bdcPayload,
    );

    return {
      success: response.success,
      errorMessage: response.errorMessage,
      externalReference: response.transactionId,
      rawResponse: response,
    };
  }

  // ── Inbound: Booking.com payload → Canonical ──────────────

  parseWebhookPayload(rawPayload: unknown): CanonicalReservation {
    const bdc = rawPayload as BookingComInboundReservation;

    if (!bdc.reservation_id || !bdc.guest || !bdc.rooms || !bdc.checkin || !bdc.checkout) {
      throw new Error('Invalid Booking.com webhook payload: missing required fields');
    }

    return {
      externalBookingId: bdc.reservation_id,
      channelCode: 'BOOKING_COM',
      guest: {
        firstName: bdc.guest.first_name,
        lastName: bdc.guest.last_name,
        email: bdc.guest.email,
        phone: bdc.guest.phone,
      },
      rooms: bdc.rooms.map((room) => ({
        externalRoomId: room.room_id,
        externalRatePlanId: room.rate_plan_id,
        adults: room.adults,
        children: room.children,
        dailyRates: room.daily_rates.map((dr) => ({
          date: dr.date,
          amount: parseFloat(dr.amount),
          currency: dr.currency,
        })),
      })),
      arrivalDate: bdc.checkin,
      departureDate: bdc.checkout,
      totalAmount: parseFloat(bdc.total_amount),
      currency: bdc.currency,
      paymentInfo: bdc.payment
        ? {
            cardType: bdc.payment.card_type,
            cardNumberMasked: bdc.payment.card_number_masked,
            expiryDate: bdc.payment.expiry_date,
          }
        : undefined,
    };
  }

  // ── Reservation polling & acknowledgement ─────────────────

  async fetchReservations(
    credentials: Record<string, unknown>,
    _window: DateWindow,
  ): Promise<CanonicalReservation[]> {
    this.logger.log('Polling Booking.com reservations (stub)');
    // In production: call Booking.com reservation API with date window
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
    // Booking.com sends VCC data inline with the reservation webhook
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
   * Compact consecutive same-value dates into date ranges for Booking.com.
   * This is a simplified version; production would merge contiguous dates.
   */
  private compactDateRanges(
    dates: Array<{ date: string; value: number }>,
    valueKey: string,
  ): Array<{ startDate: string; endDate: string; availability: number }> {
    return dates.map((d) => ({
      startDate: d.date,
      endDate: d.date,
      availability: d.value,
    }));
  }
}
