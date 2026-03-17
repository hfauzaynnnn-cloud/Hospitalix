import { ReservationsService } from '../reservations.service';
import { GuestsService } from '../../guests/guests.service';

describe('ReservationsService (unit)', () => {
  const prisma: any = {
    $transaction: jest.fn(),
    reservation: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    reservationRoom: { create: jest.fn() },
    reservationDailyRate: { create: jest.fn() },
    reservationGuest: { create: jest.fn() },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { create: jest.fn(), update: jest.fn() },
  };

  const audit: any = { recordEvent: jest.fn() };
  const guests: any = {
    findOrCreateGuestForProperty: jest.fn(),
  };

  const service = new ReservationsService(prisma, audit, guests);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: any) =>
      fn(prisma),
    );
  });

  it('creates a reservation successfully', async () => {
    guests.findOrCreateGuestForProperty.mockResolvedValue({
      id: 'guest-1',
    });
    prisma.reservation.create.mockResolvedValue({
      id: 'res-1',
      status: 'confirmed',
      arrivalDate: new Date('2026-03-20'),
      departureDate: new Date('2026-03-22'),
    });

    const result = await service.createReservation({
      dto: {
        guest: {
          firstName: 'John',
          lastName: 'Doe',
        },
        rooms: [
          {
            roomTypeId: 'rt-1',
            adults: 2,
            children: 0,
          },
        ],
        arrivalDate: '2026-03-20',
        departureDate: '2026-03-22',
        source: 'direct',
      } as any,
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('res-1');
    expect(prisma.reservation.create).toHaveBeenCalled();
    expect(prisma.reservationRoom.create).toHaveBeenCalled();
    expect(prisma.reservationStatusHistory.create).toHaveBeenCalled();
    expect(prisma.stayRecord.create).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RESERVATION_CREATED',
        entityId: 'res-1',
      }),
    );
  });

  it('rejects invalid reservation dates', async () => {
    await expect(
      service.createReservation({
        dto: {
          guest: {
            firstName: 'John',
            lastName: 'Doe',
          },
          rooms: [
            {
              roomTypeId: 'rt-1',
              adults: 2,
              children: 0,
            },
          ],
          arrivalDate: '2026-03-22',
          departureDate: '2026-03-20',
          source: 'direct',
        } as any,
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'RES_001',
      }),
    });
  });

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
      arrivalDate: new Date().toISOString().substring(0, 10),
      departureDate: new Date().toISOString().substring(0, 10),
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

