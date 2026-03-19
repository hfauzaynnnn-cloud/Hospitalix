import { Injectable, Logger } from '@nestjs/common';

/**
 * Airbnb-specific API types.
 * Airbnb uses a Listing-centric instead of Room-centric model.
 */
export interface AirbnbAvailabilityRequest {
  listing_id: string; // Map propertyId to listing_id if using 1:1, or room type depending on integration mode
  availability_updates: Array<{
    listing_id: string;
    dates: Array<{
      date: string;
      available: boolean; // Airbnb usually operates on boolean availability instead of allotment numbers or uses a distinct 'inventory' endpoint
    }>;
  }>;
}

export interface AirbnbRateRequest {
  listing_id: string;
  rate_updates: Array<{
    listing_id: string;
    dates: Array<{
      date: string;
      price: number;
      currency: string;
    }>;
  }>;
}

export interface AirbnbRestrictionRequest {
  listing_id: string;
  restriction_updates: Array<{
    listing_id: string;
    dates: Array<{
      date: string;
      closed_to_arrival?: boolean;
      closed_to_departure?: boolean;
      min_nights?: number;
      max_nights?: number;
    }>;
  }>;
}

export interface AirbnbApiResponse {
  success: boolean;
  message?: string;
  sync_id?: string;
}

export interface AirbnbListing {
  id: string;
  name: string;
  person_capacity: number;
}

export interface AirbnbRatePlan { // Usually Airbnb doesn't use multiple rate plans heavily, but keeping stub for alignment
  id: string;
  name: string;
}

/**
 * Raw inbound webhook shape from Airbnb.
 */
export interface AirbnbInboundReservation {
  reservation_code: string;
  listing_id: string; // The property / room identifier
  status: string; // "accepted", "cancelled"
  guest: {
    first_name: string;
    last_name: string;
    email?: string;
    phone?: string;
  };
  details: {
    number_of_adults: number;
    number_of_children: number;
    start_date: string; // YYYY-MM-DD
    end_date: string;   // YYYY-MM-DD
  };
  pricing_expected: {
    host_payout_amount: number;
    currency: string;
    nightly_rates: Array<{
      date: string; // YYYY-MM-DD
      amount: number;
    }>;
  };
  virtual_card?: {
    cardType: string;
    cardNumber: string;
    expiryDate: string;
  };
}

/**
 * Mockable HTTP client for Airbnb Connectivity API.
 */
@Injectable()
export class AirbnbClient {
  private readonly logger = new Logger(AirbnbClient.name);

  async validateCredentials(params: {
    username: string;
    password: string; // Often OAuth tokens in reality
    hotelId: string; // This translates to Airbnb Account ID or primary Listing ID
  }): Promise<{ valid: boolean; error?: string }> {
    this.logger.log(`Validating Airbnb credentials for hotel ${params.hotelId}`);
    if (!params.username || !params.password || !params.hotelId) {
      return { valid: false, error: 'Missing required credentials (username, password, hotelId)' };
    }
    return { valid: true };
  }

  async fetchRoomTypes(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<AirbnbListing[]> {
    this.logger.log(`Fetching listings (room types) from Airbnb for hotel ${params.hotelId}`);
    return [];
  }

  async fetchRatePlans(params: {
    username: string;
    password: string;
    hotelId: string;
  }): Promise<AirbnbRatePlan[]> {
    this.logger.log(`Fetching rate plans from Airbnb for hotel ${params.hotelId}`);
    return [];
  }

  async pushAvailability(
    credentials: { username: string; password: string },
    payload: AirbnbAvailabilityRequest,
  ): Promise<AirbnbApiResponse> {
    this.logger.log(`Pushing availability to Airbnb for hotel ${payload.listing_id}`);
    return { success: true, sync_id: `airbnb-avail-${Date.now()}` };
  }

  async pushRates(
    credentials: { username: string; password: string },
    payload: AirbnbRateRequest,
  ): Promise<AirbnbApiResponse> {
    this.logger.log(`Pushing rates to Airbnb for hotel ${payload.listing_id}`);
    return { success: true, sync_id: `airbnb-rate-${Date.now()}` };
  }

  async pushRestrictions(
    credentials: { username: string; password: string },
    payload: AirbnbRestrictionRequest,
  ): Promise<AirbnbApiResponse> {
    this.logger.log(`Pushing restrictions to Airbnb for hotel ${payload.listing_id}`);
    return { success: true, sync_id: `airbnb-restr-${Date.now()}` };
  }

  async acknowledgeReservation(
    credentials: { username: string; password: string },
    reservationId: string,
  ): Promise<AirbnbApiResponse> {
    this.logger.log(`Acknowledging reservation ${reservationId} on Airbnb`);
    return { success: true, sync_id: `airbnb-ack-${Date.now()}` };
  }
}
