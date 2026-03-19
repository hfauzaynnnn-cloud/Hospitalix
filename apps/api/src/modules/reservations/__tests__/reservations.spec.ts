import { ReservationsService } from '../reservations.service';

describe('ReservationsService (unit)', () => {
  const prisma: any = {
    $transaction: jest.fn(),
    reservation: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    reservationRoom: { create: jest.fn().mockResolvedValue({ id: 'rr-1' }) },
    reservationDailyRate: { create: jest.fn() },
    reservationGuest: { create: jest.fn() },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { create: jest.fn(), update: jest.fn() },
    roomType: { findUnique: jest.fn() },
  };

  const audit: any = { recordEvent: jest.fn() };
  const guests: any = {
    findOrCreateGuestForProperty: jest.fn(),
  };
  const availabilityService: any = {
    checkAvailability: jest.fn(),
  };
  const ratesService: any = {
    calculateRate: jest.fn(),
  };
  const restrictionsService: any = {
    validateBookingRestrictions: jest.fn(),
  };

  const service = new ReservationsService(
    prisma,
    audit,
    guests,
    availabilityService,
    ratesService,
    restrictionsService,
  );

  const baseDto = {
    guest: { firstName: 'John', lastName: 'Doe' },
    rooms: [{ roomTypeId: 'rt-1', ratePlanId: 'rp-1', adults: 2, children: 0 }],
    arrivalDate: '2026-03-20',
    departureDate: '2026-03-22',
    source: 'direct',
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
  });

  // ── helper to set up a successful booking scenario ─────────
  function setupSuccessfulBooking(rateAmount = 200, rateSource = 'rate_plan') {
    availabilityService.checkAvailability.mockResolvedValue({ available: true, minAvailable: 3 });
    restrictionsService.validateBookingRestrictions.mockResolvedValue([]);
    ratesService.calculateRate.mockResolvedValue({ amount: rateAmount, source: rateSource });
    guests.findOrCreateGuestForProperty.mockResolvedValue({ id: 'guest-1' });
    prisma.reservation.create.mockResolvedValue({
      id: 'res-1',
      status: 'confirmed',
      arrivalDate: new Date('2026-03-20'),
      departureDate: new Date('2026-03-22'),
    });
  }

  // ── 1. Successful reservation with calculated daily rates ──
  it('creates a reservation with calculated daily rates', async () => {
    setupSuccessfulBooking(250, 'rate_plan');

    const result = await service.createReservation({
      dto: baseDto,
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('res-1');
    expect(availabilityService.checkAvailability).toHaveBeenCalledWith(
      expect.objectContaining({ roomTypeId: 'rt-1', roomsNeeded: 1 }),
    );
    expect(restrictionsService.validateBookingRestrictions).toHaveBeenCalledWith(
      expect.objectContaining({ ratePlanId: 'rp-1', roomTypeId: 'rt-1' }),
    );
    // 2-night stay = 2 calls to calculateRate
    expect(ratesService.calculateRate).toHaveBeenCalledTimes(2);
    // daily rates created for each night
    expect(prisma.reservationDailyRate.create).toHaveBeenCalledTimes(2);
    // room total = 250 * 2 = 500
    expect(prisma.reservationRoom.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ totalAmount: 500 }),
      }),
    );
    expect(prisma.reservationStatusHistory.create).toHaveBeenCalled();
    expect(prisma.stayRecord.create).toHaveBeenCalled();
  });

  // ── 2. Blocked: no availability ────────────────────────────
  it('blocks creation when no availability', async () => {
    availabilityService.checkAvailability.mockResolvedValue({ available: false, minAvailable: 0 });

    await expect(
      service.createReservation({
        dto: baseDto,
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'RES_002' }),
    });

    expect(ratesService.calculateRate).not.toHaveBeenCalled();
    expect(prisma.reservation.create).not.toHaveBeenCalled();
  });

  // ── 3. Blocked: stop-sell ──────────────────────────────────
  it('blocks creation when stop-sell applies', async () => {
    availabilityService.checkAvailability.mockResolvedValue({ available: true, minAvailable: 3 });
    restrictionsService.validateBookingRestrictions.mockResolvedValue([
      { date: '2026-03-20', violation: 'stop_sell' },
    ]);

    await expect(
      service.createReservation({
        dto: baseDto,
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'RES_003' }),
    });

    expect(prisma.reservation.create).not.toHaveBeenCalled();
  });

  // ── 4. Blocked: CTA / CTD ─────────────────────────────────
  it('blocks creation when CTA/CTD applies', async () => {
    availabilityService.checkAvailability.mockResolvedValue({ available: true, minAvailable: 5 });
    restrictionsService.validateBookingRestrictions.mockResolvedValue([
      { date: '2026-03-20', violation: 'closed_to_arrival' },
    ]);

    await expect(
      service.createReservation({
        dto: baseDto,
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'RES_003',
        message: 'Booking restrictions violated',
      }),
    });
  });

  // ── 5. Blocked: min/max LOS ────────────────────────────────
  it('blocks creation when min LOS fails', async () => {
    availabilityService.checkAvailability.mockResolvedValue({ available: true, minAvailable: 5 });
    restrictionsService.validateBookingRestrictions.mockResolvedValue([
      { date: '2026-03-20', violation: 'min_los_5_nights_required' },
    ]);

    await expect(
      service.createReservation({
        dto: baseDto,
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'RES_003' }),
    });
  });

  // ── 6. Override rate applied ────────────────────────────────
  it('creates reservation with override rate applied', async () => {
    setupSuccessfulBooking(350, 'override');

    const result = await service.createReservation({
      dto: baseDto,
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('res-1');
    // Each night at 350, 2 nights = 700
    expect(prisma.reservationRoom.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ totalAmount: 700 }),
      }),
    );
  });

  // ── 7. Derived rate plan applied ───────────────────────────
  it('creates reservation with derived rate plan applied', async () => {
    setupSuccessfulBooking(180, 'derived');

    const result = await service.createReservation({
      dto: baseDto,
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('res-1');
    // Each night at 180, 2 nights = 360
    expect(prisma.reservationRoom.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ totalAmount: 360 }),
      }),
    );
  });

  // ── 8. Audit event for integrated booking ──────────────────
  it('creates audit event with rate data for integrated booking', async () => {
    setupSuccessfulBooking(200, 'rate_plan');

    await service.createReservation({
      dto: baseDto,
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RESERVATION_CREATED',
        entityId: 'res-1',
        propertyId: 'prop-1',
        afterState: expect.objectContaining({
          roomRateData: expect.arrayContaining([
            expect.objectContaining({
              roomTypeId: 'rt-1',
              ratePlanId: 'rp-1',
              totalAmount: 400,
              nights: 2,
            }),
          ]),
        }),
      }),
    );
  });

  // ── 9. Rejects invalid dates ───────────────────────────────
  it('rejects invalid reservation dates', async () => {
    await expect(
      service.createReservation({
        dto: {
          ...baseDto,
          arrivalDate: '2026-03-22',
          departureDate: '2026-03-20',
        },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'RES_001' }),
    });
  });

  // ── Existing lifecycle tests ───────────────────────────────

  it('cancels a reservation successfully', async () => {
    const existing = {
      id: 'res-1',
      propertyId: 'prop-1',
      status: 'confirmed',
    } as any;
    prisma.reservation.findFirst.mockResolvedValue(existing);
    prisma.reservation.update.mockResolvedValue({
      ...existing,
      status: 'cancelled',
    });

    const result = await service.cancelReservation({
      id: 'res-1',
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.status).toBe('cancelled');
    expect(prisma.reservationStatusHistory.create).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RESERVATION_CANCELLED',
      }),
    );
  });

  it('blocks cancellation after check-in', async () => {
    prisma.reservation.findFirst.mockResolvedValue({
      id: 'res-1',
      propertyId: 'prop-1',
      status: 'checked_in',
    } as any);

    await expect(
      service.cancelReservation({
        id: 'res-1',
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'RES_012',
      }),
    });
  });

  it('checks in successfully', async () => {
    const existing = {
      id: 'res-1',
      propertyId: 'prop-1',
      status: 'confirmed',
      arrivalDate: new Date(),
      departureDate: new Date(),
    } as any;
    prisma.reservation.findFirst.mockResolvedValue(existing);
    prisma.reservation.update.mockResolvedValue({
      ...existing,
      status: 'checked_in',
    });

    const result = await service.checkIn({
      id: 'res-1',
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.status).toBe('checked_in');
    expect(prisma.stayRecord.update).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'STAY_CHECKED_IN',
      }),
    );
  });

  it('blocks invalid check-in transition', async () => {
    prisma.reservation.findFirst.mockResolvedValue({
      id: 'res-1',
      propertyId: 'prop-1',
      status: 'cancelled',
      arrivalDate: new Date(),
      departureDate: new Date(),
    } as any);

    await expect(
      service.checkIn({
        id: 'res-1',
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'RES_020',
      }),
    });
  });

  it('checks out successfully', async () => {
    const existing = {
      id: 'res-1',
      propertyId: 'prop-1',
      status: 'checked_in',
    } as any;
    prisma.reservation.findFirst.mockResolvedValue(existing);
    prisma.reservation.update.mockResolvedValue({
      ...existing,
      status: 'checked_out',
    });

    const result = await service.checkOut({
      id: 'res-1',
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.status).toBe('checked_out');
    expect(prisma.stayRecord.update).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'STAY_CHECKED_OUT',
      }),
    );
  });
});

