import { ChannelsService } from '../channels.service';
import { AriPushService } from '../ari-push.service';
import { BookingImportService } from '../booking-import.service';

// ── Shared mock factories ────────────────────────────────────

function makePrisma(): any {
  return {
    channel: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    channelRoomMapping: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    channelRatePlanMapping: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    channelSyncLog: { create: jest.fn() },
    channelRawPayload: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    roomType: { findUnique: jest.fn() },
    ratePlan: { findUnique: jest.fn() },
    $transaction: jest.fn(),
    reservation: { create: jest.fn() },
    reservationRoom: { create: jest.fn().mockResolvedValue({ id: 'rr-1' }) },
    reservationDailyRate: { create: jest.fn() },
    reservationGuest: { create: jest.fn() },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { create: jest.fn() },
  };
}

function makeAudit(): any {
  return { recordEvent: jest.fn() };
}

// =============================================================
// ChannelsService tests
// =============================================================

describe('ChannelsService (unit)', () => {
  let prisma: any;
  let audit: any;
  let service: ChannelsService;

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    service = new ChannelsService(prisma, audit);
    jest.clearAllMocks();
  });

  // ── 1. Channel connection creation ──────────────────────
  it('creates a channel connection', async () => {
    prisma.channel.findUnique.mockResolvedValue(null);
    prisma.channel.create.mockResolvedValue({
      id: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      name: 'Booking.com',
      status: 'INACTIVE',
    });

    const result = await service.createChannel({
      dto: { channelCode: 'BOOKING_COM' as any, name: 'Booking.com' },
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('ch-1');
    expect(result.channelCode).toBe('BOOKING_COM');
    expect(prisma.channel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          propertyId: 'prop-1',
          channelCode: 'BOOKING_COM',
          status: 'INACTIVE',
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_CREATED',
        entityType: 'channel',
        entityId: 'ch-1',
      }),
    );
  });

  it('rejects duplicate channel connection', async () => {
    prisma.channel.findUnique.mockResolvedValue({ id: 'ch-existing' });

    await expect(
      service.createChannel({
        dto: { channelCode: 'BOOKING_COM' as any, name: 'Booking.com' },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CH_001' }),
    });
  });

  // ── 2. Room mapping creation ────────────────────────────
  it('creates a room mapping', async () => {
    prisma.channel.findFirst.mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1' });
    prisma.roomType.findUnique.mockResolvedValue({ id: 'rt-1', propertyId: 'prop-1' });
    prisma.channelRoomMapping.create.mockResolvedValue({
      id: 'crm-1',
      channelId: 'ch-1',
      roomTypeId: 'rt-1',
      externalRoomId: 'ext-room-123',
    });

    const result = await service.createRoomMapping({
      dto: {
        channelId: 'ch-1',
        roomTypeId: 'rt-1',
        externalRoomId: 'ext-room-123',
        externalRoomName: 'Deluxe King',
      },
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('crm-1');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_ROOM_MAPPED',
        entityType: 'channel_room_mapping',
      }),
    );
  });

  // ── 3. Rate plan mapping creation ───────────────────────
  it('creates a rate plan mapping', async () => {
    prisma.channel.findFirst.mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1' });
    prisma.ratePlan.findUnique.mockResolvedValue({ id: 'rp-1', propertyId: 'prop-1' });
    prisma.channelRatePlanMapping.create.mockResolvedValue({
      id: 'crpm-1',
      channelId: 'ch-1',
      ratePlanId: 'rp-1',
      externalRatePlanId: 'ext-rp-456',
    });

    const result = await service.createRatePlanMapping({
      dto: {
        channelId: 'ch-1',
        ratePlanId: 'rp-1',
        externalRatePlanId: 'ext-rp-456',
      },
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('crpm-1');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_RATE_PLAN_MAPPED',
        entityType: 'channel_rate_plan_mapping',
      }),
    );
  });

  // ── Room mapping rejects wrong property ─────────────────
  it('rejects room mapping for room type in different property', async () => {
    prisma.channel.findFirst.mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1' });
    prisma.roomType.findUnique.mockResolvedValue({ id: 'rt-1', propertyId: 'prop-OTHER' });

    await expect(
      service.createRoomMapping({
        dto: { channelId: 'ch-1', roomTypeId: 'rt-1', externalRoomId: 'x' },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CH_010' }),
    });
  });
});

// =============================================================
// AriPushService tests
// =============================================================

describe('AriPushService (unit)', () => {
  let prisma: any;
  let audit: any;
  let availabilityService: any;
  let ratesService: any;
  let restrictionsService: any;
  let channelsService: any;
  let service: AriPushService;

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    availabilityService = {
      getAvailability: jest.fn(),
    };
    ratesService = {
      calculateRate: jest.fn(),
    };
    restrictionsService = {
      getRestrictions: jest.fn(),
    };
    channelsService = {
      getChannel: jest.fn(),
      getRoomMappingsByChannel: jest.fn(),
      getRatePlanMappingsByChannel: jest.fn(),
    };
    const adapterRegistry = { resolve: jest.fn().mockReturnValue(null) } as any;
    service = new AriPushService(
      prisma,
      audit,
      availabilityService,
      ratesService,
      restrictionsService,
      channelsService,
      adapterRegistry,
    );
    jest.clearAllMocks();
  });

  // ── 4. ARI push payload generation ──────────────────────
  it('builds ARI push payload using current rates/availability/restrictions', async () => {
    channelsService.getChannel.mockResolvedValue({
      id: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
    });
    channelsService.getRoomMappingsByChannel.mockResolvedValue([
      { roomTypeId: 'rt-1', externalRoomId: 'ext-room-1', pushAri: true },
    ]);
    channelsService.getRatePlanMappingsByChannel.mockResolvedValue([
      { ratePlanId: 'rp-1', externalRatePlanId: 'ext-rp-1', pushAri: true },
    ]);

    // 2-day range: 2026-04-01 to 2026-04-03
    availabilityService.getAvailability.mockResolvedValue([
      { date: '2026-04-01', available: 5 },
      { date: '2026-04-02', available: 3 },
    ]);
    ratesService.calculateRate.mockResolvedValue({ amount: 200, source: 'rate_plan' });
    restrictionsService.getRestrictions.mockResolvedValue([]);

    const result = await service.buildAriPayload({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      startDate: '2026-04-01',
      endDate: '2026-04-03',
      actorUserId: 'user-1',
    });

    // Availability payload
    expect(result.availability.items).toHaveLength(1);
    expect(result.availability.items[0].externalRoomId).toBe('ext-room-1');
    expect(result.availability.items[0].dates).toHaveLength(2);

    // Rates payload
    expect(result.rates.items).toHaveLength(1);
    expect(result.rates.items[0].externalRatePlanId).toBe('ext-rp-1');
    expect(result.rates.items[0].dates[0].amount).toBe(200);

    // Restrictions payload
    expect(result.restrictions.items).toHaveLength(1);

    // Sync log created
    expect(prisma.channelSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channelId: 'ch-1',
          direction: 'PUSH',
          syncType: 'full_ari',
          status: 'COMPLETED',
        }),
      }),
    );

    // Audit logged
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_ARI_PUSH',
        entityType: 'channel',
        entityId: 'ch-1',
      }),
    );
  });
});

// =============================================================
// BookingImportService tests
// =============================================================

describe('BookingImportService (unit)', () => {
  let prisma: any;
  let audit: any;
  let reservationsService: any;
  let channelsService: any;
  let service: BookingImportService;

  const canonicalBooking = {
    externalBookingId: 'BK-99999',
    channelCode: 'BOOKING_COM',
    guest: { firstName: 'Jane', lastName: 'Smith', email: 'jane@test.com' },
    rooms: [
      {
        externalRoomId: 'ext-room-1',
        externalRatePlanId: 'ext-rp-1',
        adults: 2,
        children: 0,
        dailyRates: [
          { date: '2026-05-01', amount: 220, currency: 'USD' },
          { date: '2026-05-02', amount: 220, currency: 'USD' },
        ],
      },
    ],
    arrivalDate: '2026-05-01',
    departureDate: '2026-05-03',
    totalAmount: 440,
    currency: 'USD',
  };

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));

    reservationsService = {
      createReservation: jest.fn().mockResolvedValue({
        id: 'res-imported-1',
        status: 'confirmed',
      }),
    };

    channelsService = {
      findChannelByPropertyAndCode: jest.fn().mockResolvedValue({
        id: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        webhookSecret: 'secret-123',
        status: 'ACTIVE',
      }),
      resolveInternalRoomTypeId: jest.fn().mockResolvedValue('rt-1'),
      resolveInternalRatePlanId: jest.fn().mockResolvedValue('rp-1'),
    };

    service = new BookingImportService(prisma, audit, reservationsService, channelsService);
    jest.clearAllMocks();

    // Default: no existing payload (first-time import)
    prisma.channelRawPayload.findUnique.mockResolvedValue(null);
    prisma.channelRawPayload.create.mockResolvedValue({ id: 'crp-1' });

    // Re-apply defaults after clearAllMocks
    channelsService.findChannelByPropertyAndCode.mockResolvedValue({
      id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM',
      webhookSecret: 'secret-123', status: 'ACTIVE',
    });
    channelsService.resolveInternalRoomTypeId.mockResolvedValue('rt-1');
    channelsService.resolveInternalRatePlanId.mockResolvedValue('rp-1');
    reservationsService.createReservation.mockResolvedValue({
      id: 'res-imported-1', status: 'confirmed',
    });
    prisma.channelRawPayload.findUnique.mockResolvedValue(null);
    prisma.channelRawPayload.create.mockResolvedValue({ id: 'crp-1' });
  });

  // ── 5. Inbound booking webhook creates reservation ──────
  it('imports an inbound booking and creates a reservation', async () => {
    const result = await service.importBooking({
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      rawPayload: canonicalBooking,
      canonical: canonicalBooking,
      actorUserId: 'system',
    });

    expect(result.status).toBe('imported');
    expect(result.reservationId).toBe('res-imported-1');

    // Reservation created via reservations service
    expect(reservationsService.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        dto: expect.objectContaining({
          source: 'ota',
          externalReference: 'BOOKING_COM:BK-99999',
          guest: expect.objectContaining({ firstName: 'Jane' }),
          rooms: expect.arrayContaining([
            expect.objectContaining({ roomTypeId: 'rt-1', ratePlanId: 'rp-1' }),
          ]),
        }),
        propertyId: 'prop-1',
      }),
    );

    // Raw payload marked as imported
    expect(prisma.channelRawPayload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'IMPORTED',
          reservationId: 'res-imported-1',
        }),
      }),
    );

    // Audit logged
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_BOOKING_IMPORTED',
        entityType: 'reservation',
        entityId: 'res-imported-1',
      }),
    );
  });

  // ── 6. Duplicate booking is idempotently ignored ────────
  it('returns duplicate when same external booking already imported', async () => {
    prisma.channelRawPayload.findUnique.mockResolvedValue({
      id: 'crp-existing',
      status: 'IMPORTED',
      reservationId: 'res-existing-1',
    });

    const result = await service.importBooking({
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      rawPayload: canonicalBooking,
      canonical: canonicalBooking,
      actorUserId: 'system',
    });

    expect(result.status).toBe('duplicate');
    expect(result.reservationId).toBe('res-existing-1');
    expect(reservationsService.createReservation).not.toHaveBeenCalled();
  });

  // ── 7. Missing room mapping stops import ────────────────
  it('returns missing_mapping when external room ID is unmapped', async () => {
    channelsService.resolveInternalRoomTypeId.mockResolvedValue(null);

    const result = await service.importBooking({
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      rawPayload: canonicalBooking,
      canonical: canonicalBooking,
      actorUserId: 'system',
    });

    expect(result.status).toBe('missing_mapping');
    expect(result.error).toContain('Unmapped external room ID');
    expect(reservationsService.createReservation).not.toHaveBeenCalled();

    // Payload marked as MISSING_MAPPING
    expect(prisma.channelRawPayload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'MISSING_MAPPING' }),
      }),
    );
  });

  // ── 8. Missing channel stops import ─────────────────────
  it('returns missing_mapping when channel not found', async () => {
    channelsService.findChannelByPropertyAndCode.mockResolvedValue(null);

    const result = await service.importBooking({
      propertyId: 'prop-1',
      channelCode: 'UNKNOWN_OTA',
      rawPayload: canonicalBooking,
      canonical: canonicalBooking,
      actorUserId: 'system',
    });

    expect(result.status).toBe('missing_mapping');
    expect(result.error).toContain('Channel not found');
  });
});
