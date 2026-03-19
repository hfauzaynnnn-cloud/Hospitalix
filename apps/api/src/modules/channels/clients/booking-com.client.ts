import { Injectable, Logger } from '@nestjs/common';

/**
 * Booking.com-specific API types for OTA_HotelAvailNotifRQ style payloads.
 */
export interface BookingComAvailabilityRequest {
  hotelId: string;
  rooms: Array<{
    roomId: string;
    dateRanges: Array<{
      startDate: string;
      endDate: string;
      availability: number;
    }>;
  }>;
}

export interface BookingComRateRequest {
  hotelId: string;
  rates: Array<{
    roomId: string;
    ratePlanId: string;
    dateRanges: Array<{
      startDate: string;
      endDate: string;
      amountBeforeTax: number;
      currencyCode: string;
    }>;
  }>;
}

export interface BookingComRestrictionRequest {
  hotelId: string;
  restrictions: Array<{
    roomId: string;
    ratePlanId?: string;
    dateRanges: Array<{
      startDate: string;
      endDate: string;
      stopSell: boolean;
      closedToArrival: boolean;
      closedToDeparture: boolean;
      minLengthOfStay?: number;
      maxLengthOfStay?: number;
    }>;
  }>;
}

export interface BookingComApiResponse {
  success: boolean;
  errorCode?: string;
  errorMessage?: string;
  transactionId?: string;
}

export interface BookingComRoomType {
  roomId: string;
  roomName: string;
  maxOccupancy: number;
}

export interface BookingComRatePlan {
  ratePlanId: string;
  ratePlanName: string;
  mealPlan?: string;
}

/**
 * Raw inbound webhook shape from Booking.com.
 * In production this would be XML parsed to JSON.
 */
export interface BookingComInboundReservation {
  reservation_id: string;
  hotel_id: string;
  status: string;
  guest: {
    first_name: string;
    last_name: string;
    email?: string;
    phone?: string;
    country?: string;
  };
  rooms: Array<{
    room_id: string;
    rate_plan_id?: string;
    adults: number;
    children: number;
    daily_rates: Array<{
      date: string;
      amount: string;
      currency: string;
    }>;
  }>;
  checkin: string;
  checkout: string;
  total_amount: string;
  currency: string;
  payment?: {
    card_type?: string;
    card_number_masked?: string;
    expiry_date?: string;
  };
}

/**
 * Mockable HTTP client for Booking.com Connectivity API.
 * In production, this would make real HTTP calls to Booking.com endpoints.
 * For the foundation, all methods return mock responses and can be easily
 * overridden/mocked in tests.
 */
@Injectable()
export class BookingComClient {
  private readonly logger = new Logger(BookingComClient.name);

  async validateCredentials(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<{ valid: boolean; error?: string }> {
    this.logger.log(`Validating Booking.com credentials for hotel ${params.hotelId}`);
    // In production: POST to Booking.com auth endpoint
    // For foundation: return success for non-empty credentials
    if (!params.username || !params.password || !params.hotelId) {
      return { valid: false, error: 'Missing required credentials (username, password, hotelId)' };
    }
    return { valid: true };
  }

  async fetchRoomTypes(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<BookingComRoomType[]> {
    this.logger.log(`Fetching room types from Booking.com for hotel ${params.hotelId}`);
    // In production: GET from Booking.com room type API
    return [];
  }

  async fetchRatePlans(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<BookingComRatePlan[]> {
    this.logger.log(`Fetching rate plans from Booking.com for hotel ${params.hotelId}`);
    // In production: GET from Booking.com rate plan API
    return [];
  }

  async pushAvailability(
    credentials: { username: string; password: string },
    payload: BookingComAvailabilityRequest,
  ): Promise<BookingComApiResponse> {
    this.logger.log(`Pushing availability to Booking.com for hotel ${payload.hotelId}`);
    // In production: POST OTA_HotelAvailNotifRQ to Booking.com
    return { success: true, transactionId: `bdc-avail-${Date.now()}` };
  }

  async pushRates(
    credentials: { username: string; password: string },
    payload: BookingComRateRequest,
  ): Promise<BookingComApiResponse> {
    this.logger.log(`Pushing rates to Booking.com for hotel ${payload.hotelId}`);
    // In production: POST OTA_HotelRateAmountNotifRQ to Booking.com
    return { success: true, transactionId: `bdc-rate-${Date.now()}` };
  }

  async pushRestrictions(
    credentials: { username: string; password: string },
    payload: BookingComRestrictionRequest,
  ): Promise<BookingComApiResponse> {
    this.logger.log(`Pushing restrictions to Booking.com for hotel ${payload.hotelId}`);
    // In production: POST OTA_HotelBookingRuleNotifRQ to Booking.com
    return { success: true, transactionId: `bdc-restr-${Date.now()}` };
  }

  async acknowledgeReservation(
    credentials: { username: string; password: string },
    reservationId: string,
  ): Promise<BookingComApiResponse> {
    this.logger.log(`Acknowledging reservation ${reservationId} on Booking.com`);
    // In production: POST confirmation to Booking.com
    return { success: true, transactionId: `bdc-ack-${Date.now()}` };
  }
}
