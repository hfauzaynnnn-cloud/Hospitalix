import { ChannelSyncService } from '../channel-sync.service';
import { ChannelInboundService } from '../channel-inbound.service';
import { ChannelConflictService } from '../channel-conflict.service';
import { FakeAdapter } from '../adapters/fake.adapter';

// ── Shared mock factories ────────────────────────────────────

function makePrisma(): any {
  return {
    channel: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    channelSyncLog: {
      create: jest.fn().mockResolvedValue({ id: 'sl-1' }),
      update: jest.fn(),
    },
    channelRoomMapping: {
      findMany: jest.fn(),
    },
    channelRatePlanMapping: {
      findMany: jest.fn(),
    },
    channelEvent: {
      create: jest.fn().mockResolvedValue({ id: 'evt-1' }),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    channelReservationLink: {
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'link-1' }),
      update: jest.fn(),
    },
    channelConflict: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'conflict-1' }),
      update: jest.fn(),
    },
    channelRawPayload: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    reservation: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    reservationStatusHistory: {
      create: jest.fn(),
    },
    reservationRoom: { create: jest.fn().mockResolvedValue({ id: 'rr-1' }) },
    reservationDailyRate: { create: jest.fn() },
    reservationGuest: { create: jest.fn() },
    stayRecord: { create: jest.fn() },
    $transaction: jest.fn(),
  };
}

function makeAudit(): any {
  return { recordEvent: jest.fn() };
}

function makeAvailability(): any {
  return {
    getAvailability: jest.fn().mockResolvedValue([
      { date: '2025-01-15', available: 5 },
      { date: '2025-01-16', available: 3 },
    ]),
  };
}

function makeRates(): any {
  return {
    calculateRate: jest.fn().mockResolvedValue({ amount: 150 }),
  };
}

function makeRestrictions(): any {
  return {
    getRestrictions: jest.fn().mockResolvedValue([
      { stopSell: false, closedToArrival: false, closedToDeparture: false, minLos: 1, maxLos: null },
    ]),
  };
}

function makeChannelsService(): any {
  return {
    findChannelByPropertyAndCode: jest.fn(),
    getRoomMappingsByChannel: jest.fn().mockResolvedValue([
      {
        id: 'crm-1',
        channelId: 'ch-1',
        roomTypeId: 'rt-1',
        externalRoomId: 'EXT-RT-001',
        pushAri: true,
        isActive: true,
      },
    ]),
    getRatePlanMappingsByChannel: jest.fn().mockResolvedValue([
      {
        id: 'crpm-1',
        channelId: 'ch-1',
        ratePlanId: 'rp-1',
        externalRatePlanId: 'EXT-RP-001',
        pushAri: true,
        isActive: true,
      },
    ]),
  };
}

function makeBookingImport(): any {
  return {
    importBooking: jest.fn().mockResolvedValue({
      status: 'imported',
      reservationId: 'res-1',
    }),
  };
}

function makeAdapterRegistry(adapter?: any): any {
  return {
    resolve: jest.fn().mockReturnValue(adapter ?? null),
  };
}

const ACTIVE_CHANNEL = {
  id: 'ch-1',
  propertyId: 'prop-1',
  channelCode: 'FAKE',
  name: 'Fake Channel',
  status: 'ACTIVE',
  syncEnabled: true,
};

const CANONICAL_RESERVATION = {
  externalBookingId: 'EXT-RES-001',
  channelCode: 'FAKE',
  guest: {
    firstName: 'Test',
    lastName: 'Guest',
    email: 'test@example.com',
  },
  rooms: [
    {
      externalRoomId: 'EXT-RT-001',
      externalRatePlanId: 'EXT-RP-001',
      adults: 2,
      children: 0,
      dailyRates: [
        { date: '2025-01-15', amount: 150, currency: 'USD' },
      ],
    },
  ],
  arrivalDate: '2025-01-15',
  departureDate: '2025-01-18',
  totalAmount: 450,
  currency: 'USD',
};

// =============================================================
// FakeAdapter tests
// =============================================================

describe('FakeAdapter (unit)', () => {
  let adapter: FakeAdapter;

  beforeEach(() => {
    adapter = new FakeAdapter();
    adapter.reset();
  });

  // ── 1. Capabilities ────────────────────────────────────────
  it('returns full capability matrix', async () => {
    const caps = await adapter.fetchCapabilities();
    expect(caps.supportsAvailabilityPush).toBe(true);
    expect(caps.supportsRatePush).toBe(true);
    expect(caps.supportsRestrictionPush).toBe(true);
    expect(caps.supportsBookingWebhook).toBe(true);
    expect(caps.supportsBookingPoll).toBe(true);
  });

  // ── 2. Validate connection (success) ───────────────────────
  it('validates connection successfully', async () => {
    const result = await adapter.validateConnection({});
    expect(result.valid).toBe(true);
  });

  // ── 3. Validate connection (failure scenario) ──────────────
  it('simulates validation failure', async () => {
    adapter.scenarios.validateFails = true;
    const result = await adapter.validateConnection({});
    expect(result.valid).toBe(false);
    expect(result.error).toContain('FAKE');
  });

  // ── 4. Push availability (success) ─────────────────────────
  it('pushes availability successfully', async () => {
    const result = await adapter.pushAvailability({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [{ externalRoomId: 'R1', dates: [{ date: '2025-01-15', available: 5 }] }],
    });
    expect(result.success).toBe(true);
    expect(adapter.pushLog).toHaveLength(1);
    expect(adapter.pushLog[0].type).toBe('availability');
  });

  // ── 5. Push availability (failure scenario) ────────────────
  it('simulates push failure', async () => {
    adapter.scenarios.pushFails = true;
    const result = await adapter.pushAvailability({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [],
    });
    expect(result.success).toBe(false);
    expect(result.errorMessage).toContain('FAKE');
  });

  // ── 6. Push rates ──────────────────────────────────────────
  it('pushes rates successfully', async () => {
    const result = await adapter.pushRates({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [{ externalRoomId: 'R1', externalRatePlanId: 'RP1', dates: [{ date: '2025-01-15', amount: 200, currency: 'USD' }] }],
    });
    expect(result.success).toBe(true);
    expect(adapter.pushLog).toHaveLength(1);
  });

  // ── 7. Push restrictions ───────────────────────────────────
  it('pushes restrictions successfully', async () => {
    const result = await adapter.pushRestrictions({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      items: [{ externalRoomId: 'R1', dates: [{ date: '2025-01-15', stopSell: false, closedToArrival: false, closedToDeparture: false }] }],
    });
    expect(result.success).toBe(true);
  });

  // ── 8. Fetch reservations ──────────────────────────────────
  it('fetches sample reservation', async () => {
    const reservations = await adapter.fetchReservations({}, { startDate: '2025-01-15', endDate: '2025-01-18' });
    expect(reservations).toHaveLength(1);
    expect(reservations[0].externalBookingId).toBe('FAKE-RES-001');
    expect(reservations[0].channelCode).toBe('FAKE');
  });

  // ── 9. Fetch reservations (empty) ──────────────────────────
  it('returns empty reservations when scenario set', async () => {
    adapter.scenarios.fetchEmpty = true;
    const reservations = await adapter.fetchReservations({}, { startDate: '2025-01-15', endDate: '2025-01-18' });
    expect(reservations).toHaveLength(0);
  });

  // ── 10. Fetch reservations (duplicate) ─────────────────────
  it('returns duplicate reservations when scenario set', async () => {
    adapter.scenarios.duplicateBooking = true;
    const reservations = await adapter.fetchReservations({}, { startDate: '2025-01-15', endDate: '2025-01-18' });
    expect(reservations).toHaveLength(2);
  });

  // ── 11. Parse webhook payload ──────────────────────────────
  it('parses webhook payload as canonical', () => {
    const parsed = adapter.parseWebhookPayload(CANONICAL_RESERVATION);
    expect(parsed.externalBookingId).toBe('EXT-RES-001');
  });

  // ── 12. Parse webhook (failure scenario) ───────────────────
  it('throws on parse failure scenario', () => {
    adapter.scenarios.parseThrows = true;
    expect(() => adapter.parseWebhookPayload({})).toThrow('FAKE');
  });

  // ── 13. Fetch room types ───────────────────────────────────
  it('returns sample room types', async () => {
    const rooms = await adapter.fetchRoomTypes({});
    expect(rooms).toHaveLength(3);
    expect(rooms[0].externalId).toBe('FAKE-RT-001');
  });

  // ── 14. Fetch rate plans ───────────────────────────────────
  it('returns sample rate plans', async () => {
    const plans = await adapter.fetchRatePlans({});
    expect(plans).toHaveLength(2);
    expect(plans[0].externalId).toBe('FAKE-RP-001');
  });

  // ── 15. Fetch payment info ─────────────────────────────────
  it('returns sample payment info', async () => {
    const info = await adapter.fetchPaymentInfo({}, 'EXT-RES-001');
    expect(info).not.toBeNull();
    expect(info!.cardType).toBe('visa');
  });

  // ── 16. Reset clears state ─────────────────────────────────
  it('reset clears scenarios and push log', async () => {
    adapter.scenarios.pushFails = true;
    await adapter.pushAvailability({ channelId: 'ch-1', propertyId: 'p-1', items: [] });
    expect(adapter.pushLog).toHaveLength(1);
    adapter.reset();
    expect(adapter.pushLog).toHaveLength(0);
    expect(adapter.scenarios.pushFails).toBeUndefined();
  });
});

// =============================================================
// ChannelSyncService tests
// =============================================================

describe('ChannelSyncService (unit)', () => {
  let prisma: any;
  let audit: any;
  let availability: any;
  let rates: any;
  let restrictions: any;
  let channelsService: any;
  let fakeAdapter: FakeAdapter;
  let adapterRegistry: any;
  let service: ChannelSyncService;

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    availability = makeAvailability();
    rates = makeRates();
    restrictions = makeRestrictions();
    channelsService = makeChannelsService();
    fakeAdapter = new FakeAdapter();
    fakeAdapter.reset();
    adapterRegistry = makeAdapterRegistry(fakeAdapter);

    prisma.channel.findFirst.mockResolvedValue(ACTIVE_CHANNEL);

    service = new ChannelSyncService(
      prisma,
      audit,
      availability,
      rates,
      restrictions,
      channelsService,
      adapterRegistry,
    );
  });

  // ── 17. Inventory push ─────────────────────────────────────
  it('pushes inventory successfully', async () => {
    const result = await service.pushInventory({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      startDate: '2025-01-15',
      endDate: '2025-01-17',
      actorUserId: 'user-1',
    });

    expect(result.allSuccess).toBe(true);
    expect(result.syncType).toBe('inventory');
    expect(result.syncLogId).toBe('sl-1');
    expect(prisma.channelSyncLog.create).toHaveBeenCalled();
    expect(prisma.channelSyncLog.update).toHaveBeenCalled();
    expect(fakeAdapter.pushLog).toHaveLength(1);
    expect(fakeAdapter.pushLog[0].type).toBe('availability');
  });

  // ── 18. Rates push ─────────────────────────────────────────
  it('pushes rates successfully', async () => {
    const result = await service.pushRates({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      startDate: '2025-01-15',
      endDate: '2025-01-17',
      actorUserId: 'user-1',
    });

    expect(result.allSuccess).toBe(true);
    expect(result.syncType).toBe('rates');
    expect(fakeAdapter.pushLog).toHaveLength(1);
  });

  // ── 19. Restrictions push ──────────────────────────────────
  it('pushes restrictions successfully', async () => {
    const result = await service.pushRestrictions({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      startDate: '2025-01-15',
      endDate: '2025-01-17',
      actorUserId: 'user-1',
    });

    expect(result.allSuccess).toBe(true);
    expect(result.syncType).toBe('restrictions');
  });

  // ── 20. Full ARI push ──────────────────────────────────────
  it('pushes full ARI successfully', async () => {
    const result = await service.pushFullAri({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      startDate: '2025-01-15',
      endDate: '2025-01-17',
      actorUserId: 'user-1',
    });

    expect(result.allSuccess).toBe(true);
    expect(result.syncType).toBe('full_ari');
    expect(result.availability).toBeDefined();
    expect(result.rates).toBeDefined();
    expect(result.restrictions).toBeDefined();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CHANNEL_FULL_ARI_PUSH' }),
    );
  });

  // ── 21. Push fails — updates channel health ────────────────
  it('records failure in sync log and channel health on push failure', async () => {
    fakeAdapter.scenarios.pushFails = true;

    const result = await service.pushInventory({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      startDate: '2025-01-15',
      endDate: '2025-01-17',
      actorUserId: 'user-1',
    });

    expect(result.allSuccess).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(prisma.channel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ healthStatus: 'degraded' }),
      }),
    );
  });

  // ── 22. Channel not found ──────────────────────────────────
  it('throws when channel not found', async () => {
    prisma.channel.findFirst.mockResolvedValue(null);

    await expect(
      service.pushInventory({
        channelId: 'ch-nonexist',
        propertyId: 'prop-1',
        startDate: '2025-01-15',
        endDate: '2025-01-17',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SYNC_001' }),
    });
  });

  // ── 23. Channel inactive ───────────────────────────────────
  it('throws when channel is not active', async () => {
    prisma.channel.findFirst.mockResolvedValue({ ...ACTIVE_CHANNEL, status: 'INACTIVE' });

    await expect(
      service.pushInventory({
        channelId: 'ch-1',
        propertyId: 'prop-1',
        startDate: '2025-01-15',
        endDate: '2025-01-17',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SYNC_002' }),
    });
  });

  // ── 24. No adapter registered ──────────────────────────────
  it('throws when no adapter registered for channel code', async () => {
    adapterRegistry.resolve.mockReturnValue(null);

    await expect(
      service.pushInventory({
        channelId: 'ch-1',
        propertyId: 'prop-1',
        startDate: '2025-01-15',
        endDate: '2025-01-17',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SYNC_004' }),
    });
  });

  // ── 25. Push to all channels ───────────────────────────────
  it('pushes to all active channels', async () => {
    prisma.channel.findMany.mockResolvedValue([
      ACTIVE_CHANNEL,
      { ...ACTIVE_CHANNEL, id: 'ch-2', channelCode: 'BOOKING_COM' },
    ]);

    const results = await service.pushToAllChannels({
      propertyId: 'prop-1',
      startDate: '2025-01-15',
      endDate: '2025-01-17',
      syncType: 'inventory',
      actorUserId: 'user-1',
    });

    expect(results).toHaveLength(2);
  });

  // ── 26. Sync disabled channel ──────────────────────────────
  it('throws when sync is disabled', async () => {
    prisma.channel.findFirst.mockResolvedValue({ ...ACTIVE_CHANNEL, syncEnabled: false });

    await expect(
      service.pushInventory({
        channelId: 'ch-1',
        propertyId: 'prop-1',
        startDate: '2025-01-15',
        endDate: '2025-01-17',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SYNC_003' }),
    });
  });
});

// =============================================================
// ChannelInboundService tests
// =============================================================

describe('ChannelInboundService (unit)', () => {
  let prisma: any;
  let audit: any;
  let channelsService: any;
  let bookingImport: any;
  let service: ChannelInboundService;

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    channelsService = makeChannelsService();
    bookingImport = makeBookingImport();
    channelsService.findChannelByPropertyAndCode.mockResolvedValue(ACTIVE_CHANNEL);
    prisma.channelEvent.findUnique.mockResolvedValue(null);

    service = new ChannelInboundService(
      prisma,
      audit,
      channelsService,
      bookingImport,
    );
  });

  // ── 27. New reservation import ─────────────────────────────
  it('imports a new reservation and creates link', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue(null);

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'new',
      actorUserId: 'system',
    });

    expect(result.status).toBe('imported');
    expect(result.reservationId).toBe('res-1');
    expect(prisma.channelReservationLink.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          externalReservationId: 'EXT-RES-001',
          channelCode: 'FAKE',
        }),
      }),
    );
  });

  // ── 28. Duplicate new reservation ──────────────────────────
  it('returns duplicate when reservation link already exists', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue({
      id: 'link-1',
      reservationId: 'res-1',
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'new',
      actorUserId: 'system',
    });

    expect(result.status).toBe('duplicate');
    expect(bookingImport.importBooking).not.toHaveBeenCalled();
  });

  // ── 29. Modification — updates dates ───────────────────────
  it('applies modification to existing reservation', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue({
      id: 'link-1',
      reservationId: 'res-1',
      channelId: 'ch-1',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-1',
      status: 'confirmed',
      arrivalDate: new Date('2025-01-15'),
      departureDate: new Date('2025-01-18'),
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: { ...CANONICAL_RESERVATION, arrivalDate: '2025-01-16', departureDate: '2025-01-20' } as any,
      eventType: 'modification',
      actorUserId: 'system',
    });

    expect(result.status).toBe('modified');
    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'res-1' },
        data: expect.objectContaining({
          arrivalDate: new Date('2025-01-16'),
          departureDate: new Date('2025-01-20'),
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CHANNEL_RESERVATION_MODIFIED' }),
    );
  });

  // ── 30. Modification on checked_out reservation ────────────
  it('creates conflict when modifying checked_out reservation', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue({
      id: 'link-1',
      reservationId: 'res-1',
      channelId: 'ch-1',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-1',
      status: 'checked_out',
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'modification',
      actorUserId: 'system',
    });

    expect(result.status).toBe('conflict');
    expect(result.conflictId).toBe('conflict-1');
    expect(prisma.channelConflict.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ conflictType: 'MODIFICATION_CONFLICT' }),
      }),
    );
  });

  // ── 31. Cancellation — cancels reservation ─────────────────
  it('cancels an existing reservation', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue({
      id: 'link-1',
      reservationId: 'res-1',
      channelId: 'ch-1',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-1',
      status: 'confirmed',
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'cancellation',
      actorUserId: 'system',
    });

    expect(result.status).toBe('cancelled');
    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'cancelled' },
      }),
    );
    expect(prisma.reservationStatusHistory.create).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CHANNEL_RESERVATION_CANCELLED' }),
    );
  });

  // ── 32. Cancellation after checkout — creates conflict ─────
  it('creates conflict for cancellation after checkout', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue({
      id: 'link-1',
      reservationId: 'res-1',
      channelId: 'ch-1',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-1',
      status: 'checked_out',
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'cancellation',
      actorUserId: 'system',
    });

    expect(result.status).toBe('conflict');
    expect(prisma.channelConflict.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ conflictType: 'CANCELLATION_AFTER_CHECKOUT' }),
      }),
    );
  });

  // ── 33. Cancellation of already cancelled — idempotent ─────
  it('returns duplicate when cancelling already cancelled reservation', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue({
      id: 'link-1',
      reservationId: 'res-1',
      channelId: 'ch-1',
    });
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-1',
      status: 'cancelled',
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'cancellation',
      actorUserId: 'system',
    });

    expect(result.status).toBe('duplicate');
  });

  // ── 34. Cancellation for unknown reservation ───────────────
  it('creates stale conflict when cancelling unknown reservation', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue(null);

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'cancellation',
      actorUserId: 'system',
    });

    expect(result.status).toBe('conflict');
    expect(prisma.channelConflict.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ conflictType: 'STALE_UPDATE' }),
      }),
    );
  });

  // ── 35. No channel found ───────────────────────────────────
  it('returns missing_mapping when no channel found', async () => {
    channelsService.findChannelByPropertyAndCode.mockResolvedValue(null);

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'UNKNOWN',
      rawPayload: {},
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'new',
      actorUserId: 'system',
    });

    expect(result.status).toBe('missing_mapping');
  });

  // ── 36. Idempotency — duplicate event ignored ──────────────
  it('ignores duplicate completed event', async () => {
    prisma.channelEvent.findUnique.mockResolvedValue({
      id: 'evt-dup',
      status: 'completed',
      externalRef: 'res-1',
    });

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'new',
      actorUserId: 'system',
    });

    expect(result.status).toBe('duplicate');
    expect(bookingImport.importBooking).not.toHaveBeenCalled();
  });

  // ── 37. Modification for unknown — treated as new ──────────
  it('treats modification for unknown reservation as new', async () => {
    prisma.channelReservationLink.findUnique.mockResolvedValue(null);

    const result = await service.processInboundReservation({
      propertyId: 'prop-1',
      channelCode: 'FAKE',
      rawPayload: CANONICAL_RESERVATION,
      canonical: CANONICAL_RESERVATION as any,
      eventType: 'modification',
      actorUserId: 'system',
    });

    expect(result.status).toBe('imported');
    expect(bookingImport.importBooking).toHaveBeenCalled();
  });
});

// =============================================================
// ChannelConflictService tests
// =============================================================

describe('ChannelConflictService (unit)', () => {
  let prisma: any;
  let audit: any;
  let service: ChannelConflictService;

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    service = new ChannelConflictService(prisma, audit);
  });

  // ── 38. List conflicts ─────────────────────────────────────
  it('lists conflicts with pagination', async () => {
    prisma.channelConflict.findMany.mockResolvedValue([{ id: 'conflict-1' }]);
    prisma.channelConflict.count.mockResolvedValue(1);

    const result = await service.listConflicts({
      propertyId: 'prop-1',
      limit: 10,
      offset: 0,
    });

    expect(result.conflicts).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  // ── 39. List with channel filter ───────────────────────────
  it('filters by channelId', async () => {
    prisma.channelConflict.findMany.mockResolvedValue([]);
    prisma.channelConflict.count.mockResolvedValue(0);

    await service.listConflicts({
      propertyId: 'prop-1',
      channelId: 'ch-1',
    });

    expect(prisma.channelConflict.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ channelId: 'ch-1' }),
      }),
    );
  });

  // ── 40. Get single conflict ────────────────────────────────
  it('gets a single conflict', async () => {
    prisma.channelConflict.findFirst.mockResolvedValue({ id: 'conflict-1', status: 'OPEN' });

    const conflict = await service.getConflict('conflict-1', 'prop-1');
    expect(conflict.id).toBe('conflict-1');
  });

  // ── 41. Get conflict — not found ───────────────────────────
  it('throws when conflict not found', async () => {
    prisma.channelConflict.findFirst.mockResolvedValue(null);

    await expect(
      service.getConflict('conflict-nope', 'prop-1'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CONFLICT_001' }),
    });
  });

  // ── 42. Resolve conflict ───────────────────────────────────
  it('resolves an open conflict', async () => {
    prisma.channelConflict.findFirst.mockResolvedValue({ id: 'conflict-1', status: 'OPEN' });
    prisma.channelConflict.update.mockResolvedValue({ id: 'conflict-1', status: 'RESOLVED' });

    const result = await service.resolveConflict({
      conflictId: 'conflict-1',
      propertyId: 'prop-1',
      resolution: 'Manually handled',
      action: 'resolve',
      actorUserId: 'user-1',
    });

    expect(result.status).toBe('RESOLVED');
    expect(prisma.channelConflict.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'RESOLVED',
          resolution: 'Manually handled',
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CHANNEL_CONFLICT_RESOLVED' }),
    );
  });

  // ── 43. Ignore conflict ────────────────────────────────────
  it('ignores a conflict', async () => {
    prisma.channelConflict.findFirst.mockResolvedValue({ id: 'conflict-1', status: 'OPEN' });
    prisma.channelConflict.update.mockResolvedValue({ id: 'conflict-1', status: 'IGNORED' });

    const result = await service.resolveConflict({
      conflictId: 'conflict-1',
      propertyId: 'prop-1',
      resolution: 'Not relevant',
      action: 'ignore',
      actorUserId: 'user-1',
    });

    expect(result.status).toBe('IGNORED');
  });

  // ── 44. Resolve already-resolved conflict ──────────────────
  it('rejects resolving a non-OPEN conflict', async () => {
    prisma.channelConflict.findFirst.mockResolvedValue({ id: 'conflict-1', status: 'RESOLVED' });

    await expect(
      service.resolveConflict({
        conflictId: 'conflict-1',
        propertyId: 'prop-1',
        resolution: 'Again',
        action: 'resolve',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CONFLICT_002' }),
    });
  });

  // ── 45. Bulk resolve ───────────────────────────────────────
  it('bulk resolves multiple conflicts', async () => {
    prisma.channelConflict.findFirst
      .mockResolvedValueOnce({ id: 'c-1', status: 'OPEN' })
      .mockResolvedValueOnce({ id: 'c-2', status: 'OPEN' })
      .mockResolvedValueOnce({ id: 'c-3', status: 'RESOLVED' });

    prisma.channelConflict.update
      .mockResolvedValueOnce({ id: 'c-1', status: 'RESOLVED' })
      .mockResolvedValueOnce({ id: 'c-2', status: 'RESOLVED' });

    const result = await service.bulkResolve({
      conflictIds: ['c-1', 'c-2', 'c-3'],
      propertyId: 'prop-1',
      resolution: 'Bulk handle',
      action: 'resolve',
      actorUserId: 'user-1',
    });

    expect(result.total).toBe(3);
    expect(result.resolved).toBe(2);
    expect(result.failed).toBe(1);
  });

  // ── 46. Conflict summary ───────────────────────────────────
  it('returns conflict summary counts', async () => {
    prisma.channelConflict.count
      .mockResolvedValueOnce(5)   // open
      .mockResolvedValueOnce(10)  // resolved
      .mockResolvedValueOnce(2)   // ignored
      .mockResolvedValueOnce(1)   // auto_resolved
      .mockResolvedValueOnce(18); // total

    const summary = await service.getConflictSummary('prop-1');

    expect(summary.open).toBe(5);
    expect(summary.resolved).toBe(10);
    expect(summary.ignored).toBe(2);
    expect(summary.autoResolved).toBe(1);
    expect(summary.total).toBe(18);
  });
});
