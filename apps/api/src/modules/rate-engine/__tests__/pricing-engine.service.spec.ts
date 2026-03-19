import { PricingEngineService } from '../pricing-engine.service';

// ── Mock Prisma builder ──────────────────────────────────

const PROP = 'prop-1';
const RP_ID = 'rp-1';
const RT_ID = 'rt-1';

function buildPrisma(overrides: any = {}) {
  return {
    ratePlan: {
      findFirst: jest.fn().mockResolvedValue({
        id: RP_ID,
        propertyId: PROP,
        code: 'BAR',
        name: 'Best Available',
        derivedFromPlanId: null,
        derivedAdjustmentPct: null,
        derivedAdjustmentAbs: null,
      }),
      findUnique: jest.fn().mockResolvedValue({
        id: RP_ID,
        propertyId: PROP,
        code: 'BAR',
        name: 'Best Available',
        derivedFromPlanId: null,
        derivedAdjustmentPct: null,
        derivedAdjustmentAbs: null,
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    ratePlanRate: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'rpr-1',
        ratePlanId: RP_ID,
        roomTypeId: RT_ID,
        amount: 200,
      }),
    },
    roomType: {
      findFirst: jest.fn().mockResolvedValue({
        id: RT_ID,
        propertyId: PROP,
        code: 'DLX',
        name: 'Deluxe',
        baseRate: 150,
        baseOccupancy: 2,
      }),
      findUnique: jest.fn().mockResolvedValue({
        id: RT_ID,
        propertyId: PROP,
        code: 'DLX',
        name: 'Deluxe',
        baseRate: 150,
        baseOccupancy: 2,
      }),
    },
    room: { count: jest.fn().mockResolvedValue(10) },
    reservationRoom: { count: jest.fn().mockResolvedValue(0) },
    // New model accessors (via (prisma as any))
    seasonalOverride: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    losRule: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    occupancyRule: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    ratePackage: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    rateStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    ...overrides,
  } as any;
}

function makeEngine(prismaOverrides: any = {}) {
  const prisma = buildPrisma(prismaOverrides);
  const engine = new PricingEngineService(prisma);
  return { engine, prisma };
}

const baseReq = {
  propertyId: PROP,
  ratePlanId: RP_ID,
  roomTypeId: RT_ID,
  arrivalDate: '2026-06-01',
  departureDate: '2026-06-04',
  adults: 2,
  children: 0,
};

// ═══════════════════════════════════════════════════════════
// 1. BASE RATE CALCULATION
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — base rate', () => {
  it('calculates base rate from rate plan rate for 3 nights', async () => {
    const { engine } = makeEngine();
    const result = await engine.calculatePricing(baseReq);

    expect(result.nights).toBe(3);
    expect(result.roomSubtotal).toBe(600); // 200 * 3
    expect(result.total).toBe(600);
    expect(result.nightlyBreakdown).toHaveLength(3);
    expect(result.nightlyBreakdown[0].baseRate).toBe(200);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(200);
  });

  it('falls back to room type base rate when plan rate not found', async () => {
    const { engine } = makeEngine({
      ratePlanRate: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const result = await engine.calculatePricing(baseReq);

    expect(result.roomSubtotal).toBe(450); // 150 * 3
    expect(result.nightlyBreakdown[0].baseRate).toBe(150);
  });

  it('throws on invalid date range', async () => {
    const { engine } = makeEngine();
    await expect(
      engine.calculatePricing({ ...baseReq, departureDate: '2026-05-30' }),
    ).rejects.toThrow('departureDate must be after arrivalDate');
  });
});

// ═══════════════════════════════════════════════════════════
// 2. SEASONAL OVERRIDES
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — seasonal overrides', () => {
  it('applies fixed seasonal override', async () => {
    const { engine } = makeEngine({
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            name: 'Summer Peak',
            startDate: new Date('2026-05-15'),
            endDate: new Date('2026-06-30'),
            overrideType: 'fixed',
            value: 300,
            priority: 10,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    // Fixed override sets rate to 300, so seasonal adj = 300 - 200 = 100
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(300);
    expect(result.roomSubtotal).toBe(900);
    expect(result.appliedRules).toContain('seasonal:Summer Peak');
  });

  it('applies percentage seasonal override', async () => {
    const { engine } = makeEngine({
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's2',
            name: 'Mild Season',
            startDate: new Date('2026-05-15'),
            endDate: new Date('2026-06-30'),
            overrideType: 'percentage',
            value: 15, // +15%
            priority: 5,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    // 200 + (200*15/100) = 200 + 30 = 230
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(230);
    expect(result.roomSubtotal).toBe(690);
  });

  it('applies amount_adjustment seasonal override', async () => {
    const { engine } = makeEngine({
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's3',
            name: 'Holiday Surcharge',
            startDate: new Date('2026-05-15'),
            endDate: new Date('2026-06-30'),
            overrideType: 'amount_adjustment',
            value: 50,
            priority: 5,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(250);
  });

  it('picks highest-priority override when multiple overlap', async () => {
    const { engine } = makeEngine({
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            name: 'Low Priority',
            startDate: new Date('2026-05-15'),
            endDate: new Date('2026-06-30'),
            overrideType: 'fixed',
            value: 250,
            priority: 5,
            isActive: true,
          },
          {
            id: 's2',
            name: 'High Priority',
            startDate: new Date('2026-05-15'),
            endDate: new Date('2026-06-30'),
            overrideType: 'fixed',
            value: 350,
            priority: 20,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(350);
    expect(result.appliedRules).toContain('seasonal:High Priority');
  });

  it('applies seasonal override only to dates within range', async () => {
    const { engine } = makeEngine({
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            name: 'Partial Season',
            startDate: new Date('2026-06-02'),
            endDate: new Date('2026-06-03'),
            overrideType: 'fixed',
            value: 300,
            priority: 10,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    // June 1: no override = 200, June 2: 300, June 3: 300
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(200);
    expect(result.nightlyBreakdown[1].effectiveRate).toBe(300);
    expect(result.nightlyBreakdown[2].effectiveRate).toBe(300);
    expect(result.roomSubtotal).toBe(800);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. LOS PRICING
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — LOS pricing', () => {
  it('applies percentage LOS discount for matching tier', async () => {
    const { engine } = makeEngine({
      losRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'los-1',
            ratePlanId: null,
            minNights: 3,
            maxNights: 5,
            discountType: 'percentage',
            value: 10, // 10% discount
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq); // 3 nights
    // 200 - (200*10/100) = 200 - 20 = 180
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(180);
    expect(result.roomSubtotal).toBe(540);
    expect(result.appliedRules).toContain('los:3-5');
  });

  it('applies fixed_nightly LOS pricing', async () => {
    const { engine } = makeEngine({
      losRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'los-2',
            ratePlanId: null,
            minNights: 3,
            maxNights: null,
            discountType: 'fixed_nightly',
            value: 160,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(160);
    expect(result.roomSubtotal).toBe(480);
  });

  it('does not apply LOS discount when stay is too short', async () => {
    const { engine } = makeEngine({
      losRule: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      departureDate: '2026-06-02', // 1 night
    });
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(200);
  });

  it('prefers plan-specific LOS rule over global', async () => {
    const { engine } = makeEngine({
      losRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'los-global',
            ratePlanId: null,
            minNights: 3,
            maxNights: null,
            discountType: 'percentage',
            value: 5,
            isActive: true,
          },
          {
            id: 'los-specific',
            ratePlanId: RP_ID,
            minNights: 3,
            maxNights: null,
            discountType: 'percentage',
            value: 15,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    // Should use the 15% plan-specific rule
    expect(result.nightlyBreakdown[0].losAdjustment).toBe(-30); // -(200*15/100)
  });
});

// ═══════════════════════════════════════════════════════════
// 4. OCCUPANCY-BASED DYNAMIC PRICING
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — occupancy pricing', () => {
  it('applies occupancy uplift when threshold exceeded', async () => {
    const { engine } = makeEngine({
      occupancyRule: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'occ-1', thresholdPct: 70, adjustmentPct: 10, isActive: true },
        ]),
      },
      room: { count: jest.fn().mockResolvedValue(10) },
      reservationRoom: { count: jest.fn().mockResolvedValue(8) }, // 80%
    });

    const result = await engine.calculatePricing(baseReq);
    // 200 + (200*10/100) = 200 + 20 = 220
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(220);
    expect(result.nightlyBreakdown[0].occupancyPct).toBe(80);
  });

  it('picks highest applicable occupancy threshold', async () => {
    const { engine } = makeEngine({
      occupancyRule: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'occ-1', thresholdPct: 90, adjustmentPct: 20, isActive: true },
          { id: 'occ-2', thresholdPct: 70, adjustmentPct: 10, isActive: true },
        ]),
      },
      room: { count: jest.fn().mockResolvedValue(10) },
      reservationRoom: { count: jest.fn().mockResolvedValue(9) }, // 90%
    });

    const result = await engine.calculatePricing(baseReq);
    // 200 + (200*20/100) = 200 + 40 = 240
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(240);
  });

  it('does not apply occupancy uplift when below threshold', async () => {
    const { engine } = makeEngine({
      occupancyRule: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'occ-1', thresholdPct: 70, adjustmentPct: 10, isActive: true },
        ]),
      },
      room: { count: jest.fn().mockResolvedValue(10) },
      reservationRoom: { count: jest.fn().mockResolvedValue(5) }, // 50%
    });

    const result = await engine.calculatePricing(baseReq);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(200);
    expect(result.nightlyBreakdown[0].occupancyAdjustment).toBe(0);
  });

  it('guardrail: occupancy adjustment cannot make rate negative', async () => {
    const { engine } = makeEngine({
      occupancyRule: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'occ-neg', thresholdPct: 50, adjustmentPct: -200, isActive: true },
        ]),
      },
      room: { count: jest.fn().mockResolvedValue(10) },
      reservationRoom: { count: jest.fn().mockResolvedValue(6) }, // 60%
    });

    const result = await engine.calculatePricing(baseReq);
    // Effective rate should be 0, not negative
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. DERIVED RATE PLANS
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — derived rates', () => {
  it('calculates derived rate with percentage adjustment', async () => {
    const parentPlan = {
      id: 'rp-parent',
      code: 'BAR',
      name: 'Base Rate',
      derivedFromPlanId: null,
      derivedAdjustmentPct: null,
      derivedAdjustmentAbs: null,
    };
    const childPlan = {
      id: 'rp-child',
      code: 'CORP',
      name: 'Corporate',
      derivedFromPlanId: 'rp-parent',
      derivedAdjustmentPct: -10, // 10% discount
      derivedAdjustmentAbs: null,
    };

    const { engine } = makeEngine({
      ratePlan: {
        findFirst: jest.fn().mockResolvedValue(childPlan),
        findUnique: jest.fn().mockImplementation(({ where }: any) => {
          if (where.id === 'rp-parent') return Promise.resolve(parentPlan);
          if (where.id === 'rp-child') return Promise.resolve(childPlan);
          return Promise.resolve(null);
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      ratePlanId: 'rp-child',
    });
    // Parent base: 200, child: 200 + (200 * -10/100) = 200 - 20 = 180
    expect(result.nightlyBreakdown[0].baseRate).toBe(180);
    expect(result.nightlyBreakdown[0].derivedAdjustment).toBe(-20);
    expect(result.roomSubtotal).toBe(540);
    expect(result.appliedRules).toContain('derived_rate');
  });

  it('calculates derived rate with absolute adjustment', async () => {
    const parentPlan = {
      id: 'rp-parent',
      derivedFromPlanId: null,
      derivedAdjustmentPct: null,
      derivedAdjustmentAbs: null,
    };
    const childPlan = {
      id: 'rp-child',
      code: 'PROMO',
      name: 'Promo',
      derivedFromPlanId: 'rp-parent',
      derivedAdjustmentPct: null,
      derivedAdjustmentAbs: -25,
    };

    const { engine } = makeEngine({
      ratePlan: {
        findFirst: jest.fn().mockResolvedValue(childPlan),
        findUnique: jest.fn().mockImplementation(({ where }: any) => {
          if (where.id === 'rp-parent') return Promise.resolve(parentPlan);
          return Promise.resolve(childPlan);
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      ratePlanId: 'rp-child',
    });
    // 200 - 25 = 175
    expect(result.nightlyBreakdown[0].baseRate).toBe(175);
    expect(result.roomSubtotal).toBe(525);
  });

  it('detects circular inheritance and throws', async () => {
    const planA = {
      id: 'rp-a',
      derivedFromPlanId: 'rp-b',
      derivedAdjustmentPct: null,
      derivedAdjustmentAbs: null,
    };
    const planB = {
      id: 'rp-b',
      derivedFromPlanId: 'rp-a',
      derivedAdjustmentPct: null,
      derivedAdjustmentAbs: null,
    };

    const { engine } = makeEngine({
      ratePlan: {
        findFirst: jest.fn().mockResolvedValue({ ...planA, code: 'A', name: 'A' }),
        findUnique: jest.fn().mockImplementation(({ where }: any) => {
          if (where.id === 'rp-a') return Promise.resolve(planA);
          if (where.id === 'rp-b') return Promise.resolve(planB);
          return Promise.resolve(null);
        }),
      },
      ratePlanRate: { findUnique: jest.fn().mockResolvedValue(null) },
    });

    await expect(
      engine.calculatePricing({ ...baseReq, ratePlanId: 'rp-a' }),
    ).rejects.toThrow('Circular derived rate plan inheritance detected');
  });
});

// ═══════════════════════════════════════════════════════════
// 6. PACKAGE / ADD-ON PRICING
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — packages', () => {
  it('calculates per_stay package', async () => {
    const { engine } = makeEngine({
      ratePackage: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pkg-1',
          code: 'BRKFST',
          name: 'Breakfast',
          calcMode: 'per_stay',
          amount: 50,
          isActive: true,
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      packageCodes: ['BRKFST'],
    });
    expect(result.packages).toHaveLength(1);
    expect(result.packages[0].totalAmount).toBe(50);
    expect(result.packagesSubtotal).toBe(50);
    expect(result.total).toBe(650); // 600 + 50
  });

  it('calculates per_night package', async () => {
    const { engine } = makeEngine({
      ratePackage: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pkg-2',
          code: 'PARKING',
          name: 'Parking',
          calcMode: 'per_night',
          amount: 20,
          isActive: true,
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      packageCodes: ['PARKING'],
    });
    expect(result.packages[0].totalAmount).toBe(60); // 20 * 3 nights
    expect(result.total).toBe(660);
  });

  it('calculates per_person package', async () => {
    const { engine } = makeEngine({
      ratePackage: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pkg-3',
          code: 'TRANSFER',
          name: 'Airport Transfer',
          calcMode: 'per_person',
          amount: 30,
          isActive: true,
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      adults: 2,
      children: 1,
      packageCodes: ['TRANSFER'],
    });
    expect(result.packages[0].totalAmount).toBe(90); // 30 * 3 persons
  });

  it('calculates per_person_per_night package', async () => {
    const { engine } = makeEngine({
      ratePackage: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pkg-4',
          code: 'EXTRA_BED',
          name: 'Extra Bed',
          calcMode: 'per_person_per_night',
          amount: 15,
          isActive: true,
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      adults: 2,
      children: 1,
      packageCodes: ['EXTRA_BED'],
    });
    expect(result.packages[0].totalAmount).toBe(135); // 15 * 3 persons * 3 nights
  });

  it('skips unknown package codes gracefully', async () => {
    const { engine } = makeEngine({
      ratePackage: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      packageCodes: ['NONEXISTENT'],
    });
    expect(result.packages).toHaveLength(0);
    expect(result.total).toBe(600);
  });
});

// ═══════════════════════════════════════════════════════════
// 7. STRATEGY CONTROLS
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — strategy controls', () => {
  it('disables seasonal overrides when strategy says so', async () => {
    const { engine } = makeEngine({
      rateStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          seasonalOverridesEnabled: false,
          losPricingEnabled: true,
          occupancyPricingEnabled: true,
          packagePricingEnabled: true,
          derivedRatePlansEnabled: true,
        }),
      },
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            name: 'Peak',
            startDate: new Date('2026-05-15'),
            endDate: new Date('2026-06-30'),
            overrideType: 'fixed',
            value: 999,
            priority: 10,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    // Seasonal should NOT be applied
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(200);
    expect(result.strategy.seasonalOverridesEnabled).toBe(false);
  });

  it('disables LOS pricing when strategy says so', async () => {
    const { engine } = makeEngine({
      rateStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          seasonalOverridesEnabled: true,
          losPricingEnabled: false,
          occupancyPricingEnabled: true,
          packagePricingEnabled: true,
          derivedRatePlansEnabled: true,
        }),
      },
      losRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'los-1',
            ratePlanId: null,
            minNights: 3,
            maxNights: null,
            discountType: 'percentage',
            value: 50,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing(baseReq);
    expect(result.nightlyBreakdown[0].losAdjustment).toBe(0);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(200);
  });

  it('disables package pricing when strategy says so', async () => {
    const { engine } = makeEngine({
      rateStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          seasonalOverridesEnabled: true,
          losPricingEnabled: true,
          occupancyPricingEnabled: true,
          packagePricingEnabled: false,
          derivedRatePlansEnabled: true,
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      packageCodes: ['BRKFST'],
    });
    expect(result.packages).toHaveLength(0);
    expect(result.total).toBe(600);
  });

  it('disables derived rate plans when strategy says so', async () => {
    const childPlan = {
      id: 'rp-child',
      code: 'CORP',
      name: 'Corporate',
      derivedFromPlanId: 'rp-parent',
      derivedAdjustmentPct: -50,
      derivedAdjustmentAbs: null,
    };
    const { engine } = makeEngine({
      rateStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          seasonalOverridesEnabled: true,
          losPricingEnabled: true,
          occupancyPricingEnabled: true,
          packagePricingEnabled: true,
          derivedRatePlansEnabled: false,
        }),
      },
      ratePlan: {
        findFirst: jest.fn().mockResolvedValue(childPlan),
        findUnique: jest.fn().mockResolvedValue(childPlan),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      ratePlanId: 'rp-child',
    });
    // Derived disabled — should use plan rate directly (200), not derive from parent
    expect(result.nightlyBreakdown[0].baseRate).toBe(200);
    expect(result.nightlyBreakdown[0].derivedAdjustment).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 8. MULTI-NIGHT / ROUNDING CONSISTENCY
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — multi-night & rounding', () => {
  it('handles single-night stay', async () => {
    const { engine } = makeEngine();
    const result = await engine.calculatePricing({
      ...baseReq,
      departureDate: '2026-06-02', // 1 night
    });
    expect(result.nights).toBe(1);
    expect(result.roomSubtotal).toBe(200);
    expect(result.nightlyBreakdown).toHaveLength(1);
  });

  it('handles long stay with consistent rounding', async () => {
    const { engine } = makeEngine({
      losRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'los-long',
            ratePlanId: null,
            minNights: 6,
            maxNights: null,
            discountType: 'percentage',
            value: 15,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      departureDate: '2026-06-08', // 7 nights
    });

    expect(result.nights).toBe(7);
    // 200 - (200*15/100) = 200 - 30 = 170 per night
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(170);
    expect(result.roomSubtotal).toBe(1190); // 170 * 7
    // All nightly rates should be identical
    const rates = result.nightlyBreakdown.map((n) => n.effectiveRate);
    expect(new Set(rates).size).toBe(1);
  });
});

// ═══════════════════════════════════════════════════════════
// 9. END-TO-END INTEGRATION TEST
// ═══════════════════════════════════════════════════════════
describe('PricingEngine — end-to-end integration', () => {
  it('combines base + seasonal + LOS + occupancy + package into final total', async () => {
    const { engine } = makeEngine({
      // Seasonal: +10% on base
      seasonalOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            name: 'Peak',
            startDate: new Date('2026-05-01'),
            endDate: new Date('2026-07-01'),
            overrideType: 'percentage',
            value: 10,
            priority: 10,
            isActive: true,
          },
        ]),
      },
      // LOS: 10% discount for 3+ nights
      losRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'los-1',
            ratePlanId: null,
            minNights: 3,
            maxNights: null,
            discountType: 'percentage',
            value: 10,
            isActive: true,
          },
        ]),
      },
      // Occupancy: +5% when >60%
      occupancyRule: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'occ-1', thresholdPct: 60, adjustmentPct: 5, isActive: true },
        ]),
      },
      room: { count: jest.fn().mockResolvedValue(10) },
      reservationRoom: { count: jest.fn().mockResolvedValue(7) }, // 70%
      // Breakfast package: per_person_per_night = 25
      ratePackage: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pkg-1',
          code: 'BRKFST',
          name: 'Breakfast',
          calcMode: 'per_person_per_night',
          amount: 25,
          isActive: true,
        }),
      },
    });

    const result = await engine.calculatePricing({
      ...baseReq,
      adults: 2,
      children: 0,
      packageCodes: ['BRKFST'],
    });

    // Step-by-step for night 1:
    // Base: 200
    // Seasonal +10%: 200 * 10/100 = +20 → 220
    // LOS -10% of (200+20=220): -(220*10/100) = -22 → 198
    // Occupancy +5% of 198: 198*5/100 = +9.90 → 207.90
    expect(result.nightlyBreakdown[0].baseRate).toBe(200);
    expect(result.nightlyBreakdown[0].seasonalAdjustment).toBe(20);
    expect(result.nightlyBreakdown[0].losAdjustment).toBe(-22);
    expect(result.nightlyBreakdown[0].occupancyAdjustment).toBe(9.9);
    expect(result.nightlyBreakdown[0].effectiveRate).toBe(207.9);

    // Room subtotal: 207.90 * 3 = 623.70
    expect(result.roomSubtotal).toBe(623.7);

    // Breakfast: 25 * 2 persons * 3 nights = 150
    expect(result.packages[0].totalAmount).toBe(150);

    // Total: 623.70 + 150 = 773.70
    expect(result.total).toBe(773.7);

    // Applied rules
    expect(result.appliedRules).toContain('seasonal:Peak');
    expect(result.appliedRules).toContain('los:3-+');
    expect(result.appliedRules).toContain('occupancy:60%');
    expect(result.appliedRules).toContain('package:BRKFST');

    // Explanation should be populated
    expect(result.nightlyBreakdown[0].explanation.length).toBeGreaterThan(0);
  });
});
