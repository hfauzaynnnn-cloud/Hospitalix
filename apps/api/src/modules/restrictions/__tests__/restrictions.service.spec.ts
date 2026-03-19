import { RestrictionsService } from '../restrictions.service';

describe('RestrictionsService (unit)', () => {
  const prisma: any = {
    restriction: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new RestrictionsService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('setRestriction', () => {
    it('upserts a restriction', async () => {
      prisma.restriction.upsert.mockResolvedValue({
        id: 'restr-1',
        propertyId: 'prop-1',
        date: new Date('2026-03-20'),
        stopSell: true,
        closedToArrival: false,
        closedToDeparture: false,
        minLos: null,
        maxLos: null,
      });

      const result = await service.setRestriction({
        dto: {
          roomTypeId: 'rt-1',
          date: '2026-03-20',
          stopSell: true,
        },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      });

      expect(result.stopSell).toBe(true);
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'RESTRICTION_SET' }),
      );
    });
  });

  describe('bulkSetRestrictions', () => {
    it('creates restrictions for a date range', async () => {
      prisma.restriction.upsert.mockResolvedValue({
        id: 'restr-1',
        date: new Date('2026-03-20'),
        stopSell: true,
      });

      const result = await service.bulkSetRestrictions({
        dto: {
          roomTypeId: 'rt-1',
          startDate: '2026-03-20',
          endDate: '2026-03-22',
          stopSell: true,
        },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      });

      expect(result.count).toBe(3); // 3 days
    });

    it('rejects invalid date range', async () => {
      await expect(
        service.bulkSetRestrictions({
          dto: {
            startDate: '2026-03-25',
            endDate: '2026-03-20',
            stopSell: true,
          },
          propertyId: 'prop-1',
          actorUserId: 'user-1',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'RESTR_001' }),
      });
    });
  });

  describe('validateBookingRestrictions', () => {
    it('returns no violations when no restrictions exist', async () => {
      prisma.restriction.findMany.mockResolvedValue([]);

      const violations = await service.validateBookingRestrictions({
        propertyId: 'prop-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        arrivalDate: '2026-03-20',
        departureDate: '2026-03-23',
      });

      expect(violations).toHaveLength(0);
    });

    it('detects stop-sell violation', async () => {
      prisma.restriction.findMany.mockResolvedValue([
        {
          date: new Date('2026-03-21'),
          stopSell: true,
          closedToArrival: false,
          closedToDeparture: false,
          minLos: null,
          maxLos: null,
        },
      ]);

      const violations = await service.validateBookingRestrictions({
        propertyId: 'prop-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        arrivalDate: '2026-03-20',
        departureDate: '2026-03-23',
      });

      expect(violations).toHaveLength(1);
      expect(violations[0].violation).toBe('stop_sell');
    });

    it('detects CTA violation on arrival date', async () => {
      prisma.restriction.findMany.mockResolvedValue([
        {
          date: new Date('2026-03-20'),
          stopSell: false,
          closedToArrival: true,
          closedToDeparture: false,
          minLos: null,
          maxLos: null,
        },
      ]);

      const violations = await service.validateBookingRestrictions({
        propertyId: 'prop-1',
        arrivalDate: '2026-03-20',
        departureDate: '2026-03-23',
      });

      expect(violations.some((v) => v.violation === 'closed_to_arrival')).toBe(true);
    });

    it('detects min LOS violation', async () => {
      prisma.restriction.findMany.mockResolvedValue([
        {
          date: new Date('2026-03-20'),
          stopSell: false,
          closedToArrival: false,
          closedToDeparture: false,
          minLos: 5,
          maxLos: null,
        },
      ]);

      // 3-night stay violates minLos of 5
      const violations = await service.validateBookingRestrictions({
        propertyId: 'prop-1',
        arrivalDate: '2026-03-20',
        departureDate: '2026-03-23',
      });

      expect(violations.some((v) => v.violation.includes('min_los'))).toBe(true);
    });

    it('detects max LOS violation', async () => {
      prisma.restriction.findMany.mockResolvedValue([
        {
          date: new Date('2026-03-20'),
          stopSell: false,
          closedToArrival: false,
          closedToDeparture: false,
          minLos: null,
          maxLos: 2,
        },
      ]);

      // 3-night stay violates maxLos of 2
      const violations = await service.validateBookingRestrictions({
        propertyId: 'prop-1',
        arrivalDate: '2026-03-20',
        departureDate: '2026-03-23',
      });

      expect(violations.some((v) => v.violation.includes('max_los'))).toBe(true);
    });
  });
});
