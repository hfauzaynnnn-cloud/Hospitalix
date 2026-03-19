import { Injectable, Logger } from '@nestjs/common';

/**
 * Agoda-specific API types.
 * Agoda typically uses YCS XML or JSON for connectivity.
 */
export interface AgodaAvailabilityRequest {
  property_id: string;
  inventory: Array<{
    room_id: string;
    dates: Array<{
      start: string;
      end: string;
      allotment: number;
    }>;
  }>;
}

export interface AgodaRateRequest {
  property_id: string;
  rates: Array<{
    room_id: string;
    rate_plan_id: string;
    dates: Array<{
      start: string;
      end: string;
      price: number;
      currency: string;
    }>;
  }>;
}

export interface AgodaRestrictionRequest {
  property_id: string;
  restrictions: Array<{
    room_id: string;
    rate_plan_id?: string;
    dates: Array<{
      start: string;
      end: string;
      closed?: boolean;
      cta?: boolean;
      ctd?: boolean;
      min_los?: number;
      max_los?: number;
    }>;
  }>;
}

export interface AgodaApiResponse {
  status: number;
  message?: string;
  batch_id?: string;
}

export interface AgodaRoomType {
  room_id: string;
  name: string;
  capacity: number;
}

export interface AgodaRatePlan {
  rate_plan_id: string;
  description: string;
  board_type?: string;
}

/**
 * Raw inbound webhook shape from Agoda.
 */
export interface AgodaInboundReservation {
  reservation_id: string;
  hotel_id: string;
  booking_status: string; // "Confirmed", "Cancelled"
  guest_details: {
    first_name: string;
    last_name: string;
    email?: string;
    contact_number?: string;
  };
  stay_information: Array<{
    room_type_id: string;
    rate_category_id?: string;
    occupancy: { adult: number; child: number };
    daily_prices: Array<{
      date: string;
      amount: number;
      currency: string;
    }>;
  }>;
  check_in_date: string;
  check_out_date: string;
  payment_summary: {
    total_price: number;
    currency: string;
  };
  upc?: {
    card_type: string;
    card_number: string;
    expiration_date: string;
  };
}

/**
 * Mockable HTTP client for Agoda Connectivity API.
 */
@Injectable()
export class AgodaClient {
  private readonly logger = new Logger(AgodaClient.name);

  async validateCredentials(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<{ valid: boolean; error?: string }> {
    this.logger.log(`Validating Agoda credentials for hotel ${params.hotelId}`);
    if (!params.username || !params.password || !params.hotelId) {
      return { valid: false, error: 'Missing required credentials (username, password, hotelId)' };
    }
    return { valid: true };
  }

  async fetchRoomTypes(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<AgodaRoomType[]> {
    this.logger.log(`Fetching room types from Agoda for hotel ${params.hotelId}`);
    return [];
  }

  async fetchRatePlans(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<AgodaRatePlan[]> {
    this.logger.log(`Fetching rate plans from Agoda for hotel ${params.hotelId}`);
    return [];
  }

  async pushAvailability(
    credentials: { username: string; password: string },
    payload: AgodaAvailabilityRequest,
  ): Promise<AgodaApiResponse> {
    this.logger.log(`Pushing availability to Agoda for hotel ${payload.property_id}`);
    return { status: 200, batch_id: `agd-avail-${Date.now()}` };
  }

  async pushRates(
    credentials: { username: string; password: string },
    payload: AgodaRateRequest,
  ): Promise<AgodaApiResponse> {
    this.logger.log(`Pushing rates to Agoda for hotel ${payload.property_id}`);
    return { status: 200, batch_id: `agd-rate-${Date.now()}` };
  }

  async pushRestrictions(
    credentials: { username: string; password: string },
    payload: AgodaRestrictionRequest,
  ): Promise<AgodaApiResponse> {
    this.logger.log(`Pushing restrictions to Agoda for hotel ${payload.property_id}`);
    return { status: 200, batch_id: `agd-restr-${Date.now()}` };
  }

  async acknowledgeReservation(
    credentials: { username: string; password: string },
    reservationId: string,
  ): Promise<AgodaApiResponse> {
    this.logger.log(`Acknowledging reservation ${reservationId} on Agoda`);
    return { status: 200, batch_id: `agd-ack-${Date.now()}` };
  }
}
