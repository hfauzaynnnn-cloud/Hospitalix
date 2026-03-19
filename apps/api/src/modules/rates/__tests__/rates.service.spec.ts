import { RatesService } from '../rates.service';

describe('RatesService (unit)', () => {
  const prisma: any = {
    ratePlan: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    ratePlanRate: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    rateOverride: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    roomType: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new RatesService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createRatePlan', () => {
    it('creates a rate plan successfully', async () => {
      prisma.ratePlan.findUnique.mockResolvedValue(null);
      prisma.ratePlan.create.mockResolvedValue({
        id: 'rp-1',
        propertyId: 'prop-1',
        code: 'BAR',
        name: 'Best Available Rate',
      });

      const result = await service.createRatePlan({
        dto: { code: 'BAR', name: 'Best Available Rate' },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      });

      expect(result.code).toBe('BAR');
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'RATE_PLAN_CREATED' }),
      );
    });

    it('rejects duplicate rate plan code', async () => {
      prisma.ratePlan.findUnique.mockResolvedValue({ id: 'rp-existing' });

      await expect(
        service.createRatePlan({
          dto: { code: 'BAR', name: 'Best Available Rate' },
          propertyId: 'prop-1',
          actorUserId: 'user-1',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'RATE_001' }),
      });
    });
  });

  describe('setRatePlanRate', () => {
    it('upserts a rate plan rate', async () => {
      prisma.ratePlan.findFirst.mockResolvedValue({ id: 'rp-1' });
      prisma.roomType.findFirst.mockResolvedValue({ id: 'rt-1' });
      prisma.ratePlanRate.upsert.mockResolvedValue({
        id: 'rpr-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        amount: 200,
      });

      const result = await service.setRatePlanRate({
        dto: { ratePlanId: 'rp-1', roomTypeId: 'rt-1', amount: 200 },
        propertyId: 'prop-1',
        actorUserId: 'user-1',
      });

      expect(result.amount).toBe(200);
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'RATE_PLAN_RATE_SET' }),
      );
    });
  });

  describe('calculateRate', () => {
    it('returns override rate when present (highest priority)', async () => {
      prisma.rateOverride.findUnique.mockResolvedValue({
        amount: 350,
      });
      prisma.roomType.findUnique.mockResolvedValue({
        baseOccupancy: 2,
        extraAdultRate: 0,
        extraChildRate: 0,
      });

      const result = await service.calculateRate({
        propertyId: 'prop-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        date: new Date('2026-03-20'),
        adults: 2,
        children: 0,
      });

      expect(result.amount).toBe(350);
      expect(result.source).toBe('override');
    });

    it('falls back to rate plan rate when no override', async () => {
      prisma.rateOverride.findUnique.mockResolvedValue(null);
      prisma.ratePlan.findUnique.mockResolvedValue({
        id: 'rp-1',
        derivedFromPlanId: null,
      });
      prisma.ratePlanRate.findUnique.mockResolvedValue({
        amount: 200,
      });
      prisma.roomType.findUnique.mockResolvedValue({
        baseOccupancy: 2,
        extraAdultRate: 0,
        extraChildRate: 0,
      });

      const result = await service.calculateRate({
        propertyId: 'prop-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        date: new Date('2026-03-20'),
        adults: 2,
        children: 0,
      });

      expect(result.amount).toBe(200);
      expect(result.source).toBe('rate_plan');
    });

    it('falls back to room type base rate as last resort', async () => {
      prisma.rateOverride.findUnique.mockResolvedValue(null);
      prisma.ratePlan.findUnique.mockResolvedValue({
        id: 'rp-1',
        derivedFromPlanId: null,
      });
      prisma.ratePlanRate.findUnique.mockResolvedValue(null);
      prisma.roomType.findUnique.mockResolvedValue({
        id: 'rt-1',
        baseRate: 150,
        baseOccupancy: 2,
        extraAdultRate: 0,
        extraChildRate: 0,
      });

      const result = await service.calculateRate({
        propertyId: 'prop-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        date: new Date('2026-03-20'),
        adults: 2,
        children: 0,
      });

      expect(result.amount).toBe(150);
      expect(result.source).toBe('room_type_base');
    });

    it('applies occupancy surcharge for extra adults', async () => {
      prisma.rateOverride.findUnique.mockResolvedValue(null);
      prisma.ratePlan.findUnique.mockResolvedValue({
        id: 'rp-1',
        derivedFromPlanId: null,
      });
      prisma.ratePlanRate.findUnique.mockResolvedValue({
        amount: 200,
      });
      prisma.roomType.findUnique.mockResolvedValue({
        baseOccupancy: 2,
        extraAdultRate: 50,
        extraChildRate: 25,
      });

      const result = await service.calculateRate({
        propertyId: 'prop-1',
        ratePlanId: 'rp-1',
        roomTypeId: 'rt-1',
        date: new Date('2026-03-20'),
        adults: 3,
        children: 1,
      });

      // base 200 + 1 extra adult * 50 + 1 child * 25 = 275
      expect(result.amount).toBe(275);
      expect(result.source).toBe('rate_plan');
    });

    it('calculates derived rate from parent plan', async () => {
      // First call: override check for derived plan
      prisma.rateOverride.findUnique
        .mockResolvedValueOnce(null) // no override for derived plan
        .mockResolvedValueOnce(null); // no override for parent plan either

      // First call: derived plan lookup
      prisma.ratePlan.findUnique
        .mockResolvedValueOnce({
          id: 'rp-nrf',
          derivedFromPlanId: 'rp-bar',
          derivedAdjustmentPct: -10,
          derivedAdjustmentAbs: null,
          derivedFromPlan: { id: 'rp-bar' },
        })
        // Second call: parent plan lookup
        .mockResolvedValueOnce({
          id: 'rp-bar',
          derivedFromPlanId: null,
        });

      prisma.ratePlanRate.findUnique.mockResolvedValue({ amount: 200 });
      prisma.roomType.findUnique.mockResolvedValue({
        baseOccupancy: 2,
        extraAdultRate: 0,
        extraChildRate: 0,
      });

      const result = await service.calculateRate({
        propertyId: 'prop-1',
        ratePlanId: 'rp-nrf',
        roomTypeId: 'rt-1',
        date: new Date('2026-03-20'),
        adults: 2,
        children: 0,
      });

      // Parent rate = 200, derived = 200 - 10% = 180
      expect(result.amount).toBe(180);
      expect(result.source).toBe('derived');
    });
  });

  describe('bulkSetRateOverrides', () => {
    it('rejects invalid date range', async () => {
      await expect(
        service.bulkSetRateOverrides({
          dto: {
            ratePlanId: 'rp-1',
            roomTypeId: 'rt-1',
            startDate: '2026-03-25',
            endDate: '2026-03-20',
            amount: 300,
          },
          propertyId: 'prop-1',
          actorUserId: 'user-1',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'RATE_002' }),
      });
    });
  });
});
