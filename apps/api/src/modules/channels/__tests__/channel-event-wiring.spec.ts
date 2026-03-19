import { RatesService } from '../../rates/rates.service';
import { RestrictionsService } from '../../restrictions/restrictions.service';
import { ReservationsService } from '../../reservations/reservations.service';
import { AriDebounceService } from '../jobs/ari-debounce.service';
import { BadRequestException } from '@nestjs/common';

describe('Channel Event Wiring (Integration)', () => {
  let ariDebounce: jest.Mocked<AriDebounceService>;
  let prisma: any;
  let audit: any;
  
  // Services
  let ratesService: RatesService;
  let restrictionsService: RestrictionsService;
  let reservationsService: ReservationsService;

  beforeEach(() => {
    // Mock AriDebounceService
    ariDebounce = {
      scheduleAriPush: jest.fn(),
      futureDays: 365,
    } as any;

    // Mock Prisma
    prisma = {
      $transaction: jest.fn(async (cb) => cb(prisma)),
      ratePlan: { findFirst: jest.fn().mockResolvedValue({ id: 'rp1' }) },
      roomType: { 
        findFirst: jest.fn().mockResolvedValue({ id: 'rt1' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'rt1', baseRate: 100, baseOccupancy: 2 })
      },
      ratePlanRate: { upsert: jest.fn().mockResolvedValue({ id: 'rpr1' }) },
      rateOverride: { upsert: jest.fn().mockResolvedValue({ id: 'ro1' }) },
      restriction: { upsert: jest.fn().mockResolvedValue({ id: 'res1' }) },
      reservation: { 
        create: jest.fn().mockResolvedValue({ id: 'resv1', status: 'confirmed', arrivalDate: new Date('2026-04-01'), departureDate: new Date('2026-04-03') }),
        findFirst: jest.fn().mockResolvedValue({ id: 'resv1', status: 'confirmed', arrivalDate: new Date('2026-04-01'), departureDate: new Date('2026-04-03') }),
        update: jest.fn().mockReturnValue({ id: 'resv1', status: 'updated' }),
      },
      reservationRoom: { create: jest.fn().mockResolvedValue({ id: 'rr1' }) },
      reservationDailyRate: { create: jest.fn() },
      reservationGuest: { create: jest.fn() },
      reservationStatusHistory: { create: jest.fn() },
      stayRecord: { create: jest.fn(), update: jest.fn() },
    };

    // Mock Audit
    audit = {
      recordEvent: jest.fn().mockResolvedValue(true),
    };

    // Construct services
    ratesService = new RatesService(prisma, audit, ariDebounce);
    restrictionsService = new RestrictionsService(prisma, audit, ariDebounce);
    
    // Mock Reservations dependencies
    const guests: any = { findOrCreateGuestForProperty: jest.fn().mockResolvedValue({ id: 'g1' }) };
    const availability: any = { checkAvailability: jest.fn().mockResolvedValue({ available: true }) };
    
    // Use manual mocks for rates/restrictions within reservations to avoid deep Prisma complex mocks
    const mockRatesForRes: any = { calculateRate: jest.fn().mockResolvedValue({ amount: 150, source: 'mock' }) };
    const mockRestrForRes: any = { validateBookingRestrictions: jest.fn().mockResolvedValue([]) };

    reservationsService = new ReservationsService(
      prisma, 
      audit, 
      guests, 
      availability, 
      mockRatesForRes, 
      mockRestrForRes, 
      ariDebounce
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('RatesService Wiring', () => {
    it('setRatePlanRate should trigger future-horizon push', async () => {
      await ratesService.setRatePlanRate({
        dto: { ratePlanId: 'rp1', roomTypeId: 'rt1', amount: 120 },
        propertyId: 'prop-1',
        actorUserId: 'u1',
      });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      const args = ariDebounce.scheduleAriPush.mock.calls[0];
      
      expect(args[0]).toBe('prop-1');
      expect(args[1]).toBe('rate_change');
      // startDate is today, endDate is today + 365
      expect(args[2]).toMatch(/^\d{4}-\d{2}-\d{2}$/); 
      expect(args[3]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(args[2]).not.toEqual(args[3]); // they should differ by 365 days
    });

    it('setRateOverride should trigger exact date push', async () => {
      await ratesService.setRateOverride({
        dto: { ratePlanId: 'rp1', roomTypeId: 'rt1', date: '2026-05-10', amount: 150 },
        propertyId: 'prop-1',
        actorUserId: 'u1',
      });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-1', 'rate_change', '2026-05-10', '2026-05-10');
    });

    it('bulkSetRateOverrides should trigger single range push', async () => {
      await ratesService.bulkSetRateOverrides({
        dto: { ratePlanId: 'rp1', roomTypeId: 'rt1', startDate: '2026-06-01', endDate: '2026-06-03', amount: 160 },
        propertyId: 'prop-1',
        actorUserId: 'u1',
      });

      // It should loop for 3 days but only trigger debounce ONCE at the end
      expect(prisma.rateOverride.upsert).toHaveBeenCalledTimes(3); // Called 3 times in loop
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1); // Debounce called only once!
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-1', 'rate_change', '2026-06-01', '2026-06-03');
    });
  });

  describe('RestrictionsService Wiring', () => {
    it('setRestriction should trigger exact date push', async () => {
      await restrictionsService.setRestriction({
        dto: { date: '2026-07-15', stopSell: true },
        propertyId: 'prop-2',
        actorUserId: 'u2',
      });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-2', 'restriction_change', '2026-07-15', '2026-07-15');
    });

    it('bulkSetRestrictions should trigger single range push', async () => {
      await restrictionsService.bulkSetRestrictions({
        dto: { startDate: '2026-08-01', endDate: '2026-08-05', stopSell: true },
        propertyId: 'prop-2',
        actorUserId: 'u2',
      });

      expect(prisma.restriction.upsert).toHaveBeenCalledTimes(5);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-2', 'restriction_change', '2026-08-01', '2026-08-05');
    });
  });

  describe('ReservationsService Wiring', () => {
    const resvDto: any = {
      arrivalDate: '2026-09-10',
      departureDate: '2026-09-12', // 2 nights
      guest: { firstName: 'John', lastName: 'Doe', email: 'j@d.com', phone: '123' },
      rooms: [{ roomTypeId: 'rt1', adults: 2, children: 0 }],
      source: 'web',
    };

    it('createReservation should trigger availability_change with arrival->departure range', async () => {
      await reservationsService.createReservation({
        dto: resvDto,
        propertyId: 'prop-res',
        actorUserId: 'u3',
      });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-res', 'availability_change', '2026-09-10', '2026-09-12');
    });

    it('cancelReservation should trigger availability_change', async () => {
      await reservationsService.cancelReservation({ id: 'resv1', propertyId: 'prop-res', actorUserId: 'u3' });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      // Prisma mock returns 2026-04-01 -> 2026-04-03
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-res', 'availability_change', '2026-04-01', '2026-04-03');
    });

    it('checkIn should trigger availability_change', async () => {
      // Mock today matches arrivalDate so check-in passes
      jest.useFakeTimers().setSystemTime(new Date('2026-04-01T12:00:00Z'));
      
      await reservationsService.checkIn({ id: 'resv1', propertyId: 'prop-res', actorUserId: 'u3' });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-res', 'availability_change', '2026-04-01', '2026-04-03');
      
      jest.useRealTimers();
    });

    it('checkOut should trigger availability_change', async () => {
      // FindFirst needs to return checked_in status
      prisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'resv1', status: 'checked_in', arrivalDate: new Date('2026-04-01'), departureDate: new Date('2026-04-03')
      });

      await reservationsService.checkOut({ id: 'resv1', propertyId: 'prop-res', actorUserId: 'u3' });

      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledTimes(1);
      expect(ariDebounce.scheduleAriPush).toHaveBeenCalledWith('prop-res', 'availability_change', '2026-04-01', '2026-04-03');
    });
  });
});
