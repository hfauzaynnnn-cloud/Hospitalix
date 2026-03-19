import { BookingComAdapter } from '../adapters/booking-com.adapter';
import { BookingComClient } from '../clients/booking-com.client';
import { ChannelAdapterRegistry } from '../adapters/channel-adapter.registry';
import { AriPushService } from '../ari-push.service';
import { BookingImportService } from '../booking-import.service';
import {
  InventoryPushPayload,
  RatePushPayload,
  RestrictionPushPayload,
} from '../interfaces/channel-adapter.interface';

// ── Mock factories ──────────────────────────────────────────

function makeClient(): any {
  return {
    validateCredentials: jest.fn(),
    fetchRoomTypes: jest.fn().mockResolvedValue([]),
    fetchRatePlans: jest.fn().mockResolvedValue([]),
    pushAvailability: jest.fn().mockResolvedValue({ success: true, transactionId: 'tx-a' }),
    pushRates: jest.fn().mockResolvedValue({ success: true, transactionId: 'tx-r' }),
    pushRestrictions: jest.fn().mockResolvedValue({ success: true, transactionId: 'tx-s' }),
    acknowledgeReservation: jest.fn().mockResolvedValue({ success: true }),
  };
}

function makePrisma(): any {
  return {
    channel: { findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), findMany: jest.fn() },
    channelRoomMapping: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
    channelRatePlanMapping: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
    channelSyncLog: { create: jest.fn() },
    channelRawPayload: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    roomType: { findUnique: jest.fn() },
    ratePlan: { findUnique: jest.fn() },
  };
}

function makeAudit(): any {
  return { recordEvent: jest.fn() };
}

// =============================================================
// 1. ChannelAdapterRegistry
// =============================================================

describe('ChannelAdapterRegistry', () => {
  let client: any;
  let adapter: BookingComAdapter;
  let registry: ChannelAdapterRegistry;

  beforeEach(() => {
    client = makeClient();
    adapter = new BookingComAdapter(client);
    const mockExpedia = { channelCode: 'EXPEDIA' } as any;
    const mockAgoda = { channelCode: 'AGODA' } as any;
    const mockAirbnb = { channelCode: 'AIRBNB' } as any;
    const mockFake = { channelCode: 'FAKE' } as any;
    registry = new ChannelAdapterRegistry(adapter, mockExpedia, mockAgoda, mockAirbnb, mockFake);
  });

  it('resolves BOOKING_COM adapter by channel code', () => {
    const resolved = registry.resolve('BOOKING_COM');
    expect(resolved).toBe(adapter);
    expect(resolved!.channelCode).toBe('BOOKING_COM');
  });

  it('returns null for unregistered channel code', () => {
    expect(registry.resolve('UNKNOWN_OTA')).toBeNull();
  });

  it('reports has() correctly', () => {
    expect(registry.has('BOOKING_COM')).toBe(true);
    expect(registry.has('EXPEDIA')).toBe(true);
    expect(registry.has('AGODA')).toBe(true);
    expect(registry.has('AIRBNB')).toBe(true);
    expect(registry.has('UNKNOWN_OTA')).toBe(false);
  });

  it('lists registered adapters', () => {
    expect(registry.listRegistered()).toEqual(expect.arrayContaining(['BOOKING_COM', 'EXPEDIA', 'AGODA', 'AIRBNB', 'FAKE']));
    expect(registry.listRegistered()).toHaveLength(5);
  });
});

// =============================================================
// 2. BookingComAdapter — Connection validation
// =============================================================

describe('BookingComAdapter — Connection', () => {
  let client: any;
  let adapter: BookingComAdapter;

  beforeEach(() => {
    client = makeClient();
    adapter = new BookingComAdapter(client);
  });

  it('validates connection with correct credentials', async () => {
    client.validateCredentials.mockResolvedValue({ valid: true });

    const result = await adapter.validateConnection({
      username: 'hotel_api_user',
      password: 'secret',
      hotelId: 'H-12345',
    });

    expect(result.valid).toBe(true);
    expect(client.validateCredentials).toHaveBeenCalledWith({
      username: 'hotel_api_user',
      password: 'secret',
      hotelId: 'H-12345',
    });
  });

  it('rejects connection with invalid credentials', async () => {
    client.validateCredentials.mockResolvedValue({
      valid: false,
      error: 'Authentication failed',
    });

    const result = await adapter.validateConnection({
      username: 'bad_user',
      password: 'bad_pass',
      hotelId: 'H-12345',
    });

    expect(result.valid).toBe(false);
    expect(result.error).toBe('Authentication failed');
  });

  it('returns full capability matrix', async () => {
    const caps = await adapter.fetchCapabilities();
    expect(caps.supportsAvailabilityPush).toBe(true);
    expect(caps.supportsRatePush).toBe(true);
    expect(caps.supportsRestrictionPush).toBe(true);
    expect(caps.supportsBookingWebhook).toBe(true);
    expect(caps.supportsVirtualCards).toBe(true);
    expect(caps.supportsStopSell).toBe(true);
    expect(caps.supportsMinLos).toBe(true);
    expect(caps.supportsMaxLos).toBe(true);
    expect(caps.supportsCta).toBe(true);
    expect(caps.supportsCtd).toBe(true);
  });
});

// =============================================================
// 3. BookingComAdapter — ARI Push Translation
// =============================================================

describe('BookingComAdapter — ARI Push', () => {
  let client: any;
  let adapter: BookingComAdapter;

  beforeEach(() => {
    client = makeClient();
    adapter = new BookingComAdapter(client);
  });

  it('translates canonical availability payload to Booking.com format', async () => {
    const canonical: InventoryPushPayload = {
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [
        {
          externalRoomId: 'bdc-room-101',
          dates: [
            { date: '2026-06-01', available: 5 },
            { date: '2026-06-02', available: 3 },
          ],
        },
      ],
    };

    const result = await adapter.pushAvailability(canonical);

    expect(result.success).toBe(true);
    expect(result.externalReference).toBeDefined();

    // Verify the client was called with Booking.com-specific structure
    const bdcPayload = client.pushAvailability.mock.calls[0][1];
    expect(bdcPayload.hotelId).toBe('prop-1');
    expect(bdcPayload.rooms).toHaveLength(1);
    expect(bdcPayload.rooms[0].roomId).toBe('bdc-room-101');
    expect(bdcPayload.rooms[0].dateRanges).toHaveLength(2);
    expect(bdcPayload.rooms[0].dateRanges[0].availability).toBe(5);
  });

  it('translates canonical rate payload to Booking.com format', async () => {
    const canonical: RatePushPayload = {
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [
        {
          externalRoomId: 'bdc-room-101',
          externalRatePlanId: 'bdc-rp-1',
          dates: [
            { date: '2026-06-01', amount: 200, currency: 'USD' },
            { date: '2026-06-02', amount: 220, currency: 'USD' },
          ],
        },
      ],
    };

    const result = await adapter.pushRates(canonical);

    expect(result.success).toBe(true);

    const bdcPayload = client.pushRates.mock.calls[0][1];
    expect(bdcPayload.hotelId).toBe('prop-1');
    expect(bdcPayload.rates[0].roomId).toBe('bdc-room-101');
    expect(bdcPayload.rates[0].ratePlanId).toBe('bdc-rp-1');
    expect(bdcPayload.rates[0].dateRanges[0].amountBeforeTax).toBe(200);
    expect(bdcPayload.rates[0].dateRanges[0].currencyCode).toBe('USD');
  });

  it('translates canonical restriction payload to Booking.com format', async () => {
    const canonical: RestrictionPushPayload = {
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [
        {
          externalRoomId: 'bdc-room-101',
          dates: [
            {
              date: '2026-06-01',
              stopSell: true,
              closedToArrival: false,
              closedToDeparture: false,
              minLos: 2,
              maxLos: 7,
            },
          ],
        },
      ],
    };

    const result = await adapter.pushRestrictions(canonical);

    expect(result.success).toBe(true);

    const bdcPayload = client.pushRestrictions.mock.calls[0][1];
    expect(bdcPayload.restrictions[0].dateRanges[0].stopSell).toBe(true);
    expect(bdcPayload.restrictions[0].dateRanges[0].minLengthOfStay).toBe(2);
    expect(bdcPayload.restrictions[0].dateRanges[0].maxLengthOfStay).toBe(7);
  });

  it('returns failure when client push fails', async () => {
    client.pushAvailability.mockResolvedValue({
      success: false,
      errorCode: 'BDC_ERR',
      errorMessage: 'Hotel not found',
    });

    const result = await adapter.pushAvailability({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [],
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe('Hotel not found');
  });
});

// =============================================================
// 4. BookingComAdapter — Inbound Webhook Parsing
// =============================================================

describe('BookingComAdapter — Webhook Parsing', () => {
  let adapter: BookingComAdapter;

  beforeEach(() => {
    adapter = new BookingComAdapter(makeClient());
  });

  it('parses Booking.com inbound payload into canonical reservation', () => {
    const bdcPayload = {
      reservation_id: 'BDC-2026-99999',
      hotel_id: 'H-12345',
      status: 'new',
      guest: {
        first_name: 'Alice',
        last_name: 'Wonderland',
        email: 'alice@example.com',
        phone: '+1234567890',
        country: 'US',
      },
      rooms: [
        {
          room_id: 'bdc-room-101',
          rate_plan_id: 'bdc-rp-1',
          adults: 2,
          children: 1,
          daily_rates: [
            { date: '2026-07-01', amount: '250.00', currency: 'USD' },
            { date: '2026-07-02', amount: '250.00', currency: 'USD' },
          ],
        },
      ],
      checkin: '2026-07-01',
      checkout: '2026-07-03',
      total_amount: '500.00',
      currency: 'USD',
      payment: {
        card_type: 'Visa',
        card_number_masked: '****1234',
        expiry_date: '12/2027',
      },
    };

    const canonical = adapter.parseWebhookPayload(bdcPayload);

    expect(canonical.externalBookingId).toBe('BDC-2026-99999');
    expect(canonical.channelCode).toBe('BOOKING_COM');
    expect(canonical.guest.firstName).toBe('Alice');
    expect(canonical.guest.lastName).toBe('Wonderland');
    expect(canonical.guest.email).toBe('alice@example.com');
    expect(canonical.rooms).toHaveLength(1);
    expect(canonical.rooms[0].externalRoomId).toBe('bdc-room-101');
    expect(canonical.rooms[0].externalRatePlanId).toBe('bdc-rp-1');
    expect(canonical.rooms[0].adults).toBe(2);
    expect(canonical.rooms[0].children).toBe(1);
    expect(canonical.rooms[0].dailyRates).toHaveLength(2);
    expect(canonical.rooms[0].dailyRates[0].amount).toBe(250);
    expect(canonical.arrivalDate).toBe('2026-07-01');
    expect(canonical.departureDate).toBe('2026-07-03');
    expect(canonical.totalAmount).toBe(500);
    expect(canonical.paymentInfo?.cardType).toBe('Visa');
    expect(canonical.paymentInfo?.cardNumberMasked).toBe('****1234');
  });

  it('throws on invalid Booking.com payload', () => {
    expect(() => adapter.parseWebhookPayload({})).toThrow(
      'Invalid Booking.com webhook payload',
    );
    expect(() =>
      adapter.parseWebhookPayload({ reservation_id: 'x' }),
    ).toThrow('Invalid Booking.com webhook payload');
  });

  it('handles payload without payment info', () => {
    const bdcPayload = {
      reservation_id: 'BDC-NO-PAY',
      hotel_id: 'H-12345',
      status: 'new',
      guest: { first_name: 'Bob', last_name: 'Smith' },
      rooms: [
        {
          room_id: 'bdc-room-101',
          adults: 1,
          children: 0,
          daily_rates: [{ date: '2026-08-01', amount: '100.00', currency: 'EUR' }],
        },
      ],
      checkin: '2026-08-01',
      checkout: '2026-08-02',
      total_amount: '100.00',
      currency: 'EUR',
    };

    const canonical = adapter.parseWebhookPayload(bdcPayload);
    expect(canonical.paymentInfo).toBeUndefined();
    expect(canonical.currency).toBe('EUR');
  });
});

// =============================================================
// 5. Acknowledgement flow
// =============================================================

describe('BookingComAdapter — Acknowledgement', () => {
  let client: any;
  let adapter: BookingComAdapter;

  beforeEach(() => {
    client = makeClient();
    adapter = new BookingComAdapter(client);
  });

  it('acknowledges a reservation through the client', async () => {
    await adapter.acknowledgeReservation(
      { username: 'user', password: 'pass', hotelId: 'H-1' },
      'BDC-2026-99999',
    );

    expect(client.acknowledgeReservation).toHaveBeenCalledWith(
      { username: 'user', password: 'pass' },
      'BDC-2026-99999',
    );
  });
});

// =============================================================
// 6. Adapter-driven ARI push via AriPushService.pushAriToChannel
// =============================================================

describe('AriPushService.pushAriToChannel (adapter-aware)', () => {
  it('dispatches through adapter when registered', async () => {
    const prisma = makePrisma();
    const audit = makeAudit();
    const availService = { getAvailability: jest.fn().mockResolvedValue([{ date: '2026-06-01', available: 4 }]) };
    const ratesService = { calculateRate: jest.fn().mockResolvedValue({ amount: 150, source: 'rate_plan' }) };
    const restrictionsService = { getRestrictions: jest.fn().mockResolvedValue([]) };
    const channelsService = {
      getChannel: jest.fn().mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM' }),
      getRoomMappingsByChannel: jest.fn().mockResolvedValue([
        { roomTypeId: 'rt-1', externalRoomId: 'ext-r-1', pushAri: true },
      ]),
      getRatePlanMappingsByChannel: jest.fn().mockResolvedValue([
        { ratePlanId: 'rp-1', externalRatePlanId: 'ext-rp-1', pushAri: true },
      ]),
    };

    const mockAdapter = {
      channelCode: 'BOOKING_COM',
      pushAvailability: jest.fn().mockResolvedValue({ success: true, externalReference: 'tx-avail' }),
      pushRates: jest.fn().mockResolvedValue({ success: true, externalReference: 'tx-rate' }),
      pushRestrictions: jest.fn().mockResolvedValue({ success: true, externalReference: 'tx-restr' }),
    };
    const registry = { resolve: jest.fn().mockReturnValue(mockAdapter) } as any;

    const service = new AriPushService(
      prisma as any,
      audit,
      availService as any,
      ratesService as any,
      restrictionsService as any,
      channelsService as any,
      registry,
    );

    const result = await service.pushAriToChannel({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      startDate: '2026-06-01',
      endDate: '2026-06-02',
      actorUserId: 'user-1',
    });

    expect(result.availability.success).toBe(true);
    expect(result.rates.success).toBe(true);
    expect(result.restrictions.success).toBe(true);
    expect(mockAdapter.pushAvailability).toHaveBeenCalled();
    expect(mockAdapter.pushRates).toHaveBeenCalled();
    expect(mockAdapter.pushRestrictions).toHaveBeenCalled();
  });

  it('returns failure when no adapter registered for channel code', async () => {
    const prisma = makePrisma();
    const audit = makeAudit();
    const registry = { resolve: jest.fn().mockReturnValue(null) } as any;

    const service = new AriPushService(
      prisma as any, audit,
      {} as any, {} as any, {} as any, {} as any,
      registry,
    );

    const result = await service.pushAriToChannel({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'UNKNOWN_OTA',
      startDate: '2026-06-01',
      endDate: '2026-06-02',
      actorUserId: 'user-1',
    });

    expect(result.availability.success).toBe(false);
    expect(result.availability.errorMessage).toContain('No adapter registered');
  });
});

// =============================================================
// 7. Adapter-driven booking import through BookingImportService
// =============================================================

describe('BookingImportService — adapter-driven import', () => {
  it('imports a Booking.com-parsed reservation through existing flow', async () => {
    const prisma = makePrisma();
    const audit = makeAudit();

    prisma.channelRawPayload.findUnique.mockResolvedValue(null);
    prisma.channelRawPayload.create.mockResolvedValue({ id: 'crp-1' });

    const reservationsService = {
      createReservation: jest.fn().mockResolvedValue({ id: 'res-bdc-1', status: 'confirmed' }),
    };

    const channelsService = {
      findChannelByPropertyAndCode: jest.fn().mockResolvedValue({
        id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM',
        webhookSecret: 'sec', status: 'ACTIVE',
      }),
      resolveInternalRoomTypeId: jest.fn().mockResolvedValue('rt-1'),
      resolveInternalRatePlanId: jest.fn().mockResolvedValue('rp-1'),
    };

    const importService = new BookingImportService(
      prisma as any, audit,
      reservationsService as any,
      channelsService as any,
    );

    // Simulate adapter parsing first
    const client = makeClient();
    const adapter = new BookingComAdapter(client);
    const bdcRaw = {
      reservation_id: 'BDC-IMPORT-001',
      hotel_id: 'H-1',
      status: 'new',
      guest: { first_name: 'Test', last_name: 'Guest', email: 't@g.com' },
      rooms: [{
        room_id: 'bdc-room-1',
        rate_plan_id: 'bdc-rp-1',
        adults: 2,
        children: 0,
        daily_rates: [{ date: '2026-09-01', amount: '300.00', currency: 'USD' }],
      }],
      checkin: '2026-09-01',
      checkout: '2026-09-02',
      total_amount: '300.00',
      currency: 'USD',
    };
    const canonical = adapter.parseWebhookPayload(bdcRaw);

    const result = await importService.importBooking({
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      rawPayload: bdcRaw,
      canonical,
      actorUserId: 'system',
    });

    expect(result.status).toBe('imported');
    expect(result.reservationId).toBe('res-bdc-1');

    // Reservation service called with mapped IDs
    expect(reservationsService.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        dto: expect.objectContaining({
          source: 'ota',
          externalReference: 'BOOKING_COM:BDC-IMPORT-001',
          rooms: expect.arrayContaining([
            expect.objectContaining({ roomTypeId: 'rt-1', ratePlanId: 'rp-1' }),
          ]),
        }),
      }),
    );

    // Audit logged
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_BOOKING_IMPORTED',
        entityType: 'reservation',
        entityId: 'res-bdc-1',
      }),
    );
  });
});

// =============================================================
// 8. Room type and rate plan fetch stubs
// =============================================================

describe('BookingComAdapter — Fetch stubs', () => {
  let client: any;
  let adapter: BookingComAdapter;

  beforeEach(() => {
    client = makeClient();
    adapter = new BookingComAdapter(client);
  });

  it('fetches room types via client and maps to canonical format', async () => {
    client.fetchRoomTypes.mockResolvedValue([
      { roomId: 'bdc-101', roomName: 'Standard Double', maxOccupancy: 2 },
      { roomId: 'bdc-102', roomName: 'Deluxe King', maxOccupancy: 3 },
    ]);

    const rooms = await adapter.fetchRoomTypes({
      username: 'u',
      password: 'p',
      hotelId: 'H-1',
    });

    expect(rooms).toHaveLength(2);
    expect(rooms[0].externalId).toBe('bdc-101');
    expect(rooms[0].name).toBe('Standard Double');
    expect(rooms[1].maxOccupancy).toBe(3);
  });

  it('fetches rate plans via client and maps to canonical format', async () => {
    client.fetchRatePlans.mockResolvedValue([
      { ratePlanId: 'bdc-rp-1', ratePlanName: 'Non-Refundable', mealPlan: 'bb' },
    ]);

    const plans = await adapter.fetchRatePlans({
      username: 'u',
      password: 'p',
      hotelId: 'H-1',
    });

    expect(plans).toHaveLength(1);
    expect(plans[0].externalId).toBe('bdc-rp-1');
    expect(plans[0].name).toBe('Non-Refundable');
    expect(plans[0].mealPlan).toBe('bb');
  });
});
