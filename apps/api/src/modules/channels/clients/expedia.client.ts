import { Injectable, Logger } from '@nestjs/common';

/**
 * Expedia-specific API types.
 */
export interface ExpediaAvailabilityRequest {
  propertyId: string;
  roomTypes: Array<{
    roomId: string;
    updates: Array<{
      dateRange: { start: string; end: string };
      inventory: number;
    }>;
  }>;
}

export interface ExpediaRateRequest {
  propertyId: string;
  rates: Array<{
    roomId: string;
    ratePlanId: string;
    updates: Array<{
      dateRange: { start: string; end: string };
      amount: number;
      currency: string;
    }>;
  }>;
}

export interface ExpediaRestrictionRequest {
  propertyId: string;
  restrictions: Array<{
    roomId: string;
    ratePlanId?: string;
    updates: Array<{
      dateRange: { start: string; end: string };
      stopSell?: boolean;
      closedToArrival?: boolean;
      closedToDeparture?: boolean;
      minLos?: number;
      maxLos?: number;
    }>;
  }>;
}

export interface ExpediaApiResponse {
  success: boolean;
  errorCode?: string;
  errorMessage?: string;
  referenceId?: string;
}

export interface ExpediaRoomType {
  id: string;
  name: string;
  maxAdults: number;
}

export interface ExpediaRatePlan {
  id: string;
  name: string;
  boardBasis?: string;
}

/**
 * Raw inbound webhook shape from Expedia.
 */
export interface ExpediaInboundReservation {
  booking_id: string;
  hotel_id: string;
  status: string; // "booked", "cancelled"
  customer: {
    given_name: string;
    surname: string;
    email_address?: string;
    phone_number?: string;
  };
  room_stays: Array<{
    room_id: string;
    rate_plan_id?: string;
    guests: { adults: number; children: number };
    nightly_rates: Array<{
      date: string;
      price: string;
      currencyCode: string;
    }>;
  }>;
  dates: {
    arrival: string;
    departure: string;
  };
  pricing: {
    total: string;
    currencyCode: string;
  };
  virtual_credit_card?: {
    type: string;
    numberMasked: string;
    expiration: string;
  };
}

/**
 * Mockable HTTP client for Expedia Connectivity API.
 */
@Injectable()
export class ExpediaClient {
  private readonly logger = new Logger(ExpediaClient.name);

  async validateCredentials(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<{ valid: boolean; error?: string }> {
    this.logger.log(`Validating Expedia credentials for hotel ${params.hotelId}`);
    if (!params.username || !params.password || !params.hotelId) {
      return { valid: false, error: 'Missing required credentials (username, password, hotelId)' };
    }
    return { valid: true };
  }

  async fetchRoomTypes(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<ExpediaRoomType[]> {
    this.logger.log(`Fetching room types from Expedia for hotel ${params.hotelId}`);
    return [];
  }

  async fetchRatePlans(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<ExpediaRatePlan[]> {
    this.logger.log(`Fetching rate plans from Expedia for hotel ${params.hotelId}`);
    return [];
  }

  async pushAvailability(
    credentials: { username: string; password: string },
    payload: ExpediaAvailabilityRequest,
  ): Promise<ExpediaApiResponse> {
    this.logger.log(`Pushing availability to Expedia for hotel ${payload.propertyId}`);
    return { success: true, referenceId: `exp-avail-${Date.now()}` };
  }

  async pushRates(
    credentials: { username: string; password: string },
    payload: ExpediaRateRequest,
  ): Promise<ExpediaApiResponse> {
    this.logger.log(`Pushing rates to Expedia for hotel ${payload.propertyId}`);
    return { success: true, referenceId: `exp-rate-${Date.now()}` };
  }

  async pushRestrictions(
    credentials: { username: string; password: string },
    payload: ExpediaRestrictionRequest,
  ): Promise<ExpediaApiResponse> {
    this.logger.log(`Pushing restrictions to Expedia for hotel ${payload.propertyId}`);
    return { success: true, referenceId: `exp-restr-${Date.now()}` };
  }

  async acknowledgeReservation(
    credentials: { username: string; password: string },
    reservationId: string,
  ): Promise<ExpediaApiResponse> {
    this.logger.log(`Acknowledging reservation ${reservationId} on Expedia`);
    return { success: true, referenceId: `exp-ack-${Date.now()}` };
  }
}
