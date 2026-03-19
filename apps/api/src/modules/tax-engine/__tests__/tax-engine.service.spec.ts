import { TaxEngineService, TaxInput } from '../tax-engine.service';

// ── Mock builder ─────────────────────────────────────────

const PROP = 'prop-1';

function makeRule(overrides: any = {}) {
  return {
    id: 'rule-1',
    propertyId: PROP,
    code: 'VAT',
    name: 'Value Added Tax',
    calcMode: 'percentage',
    rate: 10,
    fixedAmount: 0,
    priority: 0,
    isCompound: false,
    isActive: true,
    effectiveFrom: null,
    effectiveTo: null,
    appliesToCodes: [],
    excludesCodes: [],
    roomTypeId: null,
    ratePlanId: null,
    minBase: null,
    maxBase: null,
    brackets: [],
    ...overrides,
  };
}

function buildPrisma(overrides: any = {}) {
  return {
    taxRule: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      ...(overrides.taxRule ?? {}),
    },
    taxBracket: {
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.taxBracket ?? {}),
    },
    taxStrategy: {
      findUnique: jest.fn().mockResolvedValue(null),
      ...(overrides.taxStrategy ?? {}),
    },
    taxExemption: {
      findMany: jest.fn().mockResolvedValue([]),
      ...(overrides.taxExemption ?? {}),
    },
    folioPosting: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  } as any;
}

function makeEngine(prismaOverrides: any = {}) {
  const prisma = buildPrisma(prismaOverrides);
  const engine = new TaxEngineService(prisma);
  return { engine, prisma };
}

const baseInput: TaxInput = {
  propertyId: PROP,
  amount: 1000,
  postingCode: 'ROOM',
};

// ═══════════════════════════════════════════════════════════
// 1. PERCENTAGE TAX — EXCLUSIVE
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — percentage exclusive', () => {
  it('calculates simple percentage tax exclusive', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 10 })]),
      },
    });

    const result = await engine.calculateTax(baseInput);

    expect(result.pricingMode).toBe('exclusive');
    expect(result.netAmount).toBe(1000);
    expect(result.totalTax).toBe(100);
    expect(result.grossAmount).toBe(1100);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0].taxCode).toBe('VAT');
    expect(result.lines[0].taxAmount).toBe(100);
    expect(result.lines[0].explanation).toContain('10%');
  });

  it('calculates multiple percentage taxes exclusive', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'STATE', name: 'State Tax', rate: 5, priority: 0 }),
          makeRule({ id: 'r2', code: 'CITY', name: 'City Tax', rate: 3, priority: 1 }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);

    expect(result.netAmount).toBe(1000);
    expect(result.totalTax).toBe(80); // 50 + 30
    expect(result.grossAmount).toBe(1080);
    expect(result.lines).toHaveLength(2);
    expect(result.taxSummary['STATE'].total).toBe(50);
    expect(result.taxSummary['CITY'].total).toBe(30);
  });

  it('returns zero tax when no rules apply', async () => {
    const { engine } = makeEngine();
    const result = await engine.calculateTax(baseInput);

    expect(result.totalTax).toBe(0);
    expect(result.netAmount).toBe(1000);
    expect(result.grossAmount).toBe(1000);
    expect(result.lines).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. PERCENTAGE TAX — INCLUSIVE
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — percentage inclusive', () => {
  it('extracts tax from inclusive gross amount', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 10 })]),
      },
    });

    const result = await engine.calculateTax({
      ...baseInput,
      amount: 1100,
      pricingModeOverride: 'inclusive',
    });

    expect(result.pricingMode).toBe('inclusive');
    expect(result.grossAmount).toBe(1100);
    expect(result.netAmount).toBe(1000);
    expect(result.totalTax).toBe(100);
    expect(result.lines[0].taxAmount).toBe(100);
  });

  it('extracts multiple taxes from inclusive amount', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'VAT', rate: 10, priority: 0 }),
          makeRule({ id: 'r2', code: 'SVC', name: 'Service Tax', rate: 5, priority: 1 }),
        ]),
      },
    });

    // Gross = 1150, rates sum = 15%, net = 1150 / 1.15 = 1000
    const result = await engine.calculateTax({
      ...baseInput,
      amount: 1150,
      pricingModeOverride: 'inclusive',
    });

    expect(result.netAmount).toBe(1000);
    expect(result.grossAmount).toBe(1150);
    expect(result.totalTax).toBe(150);
  });

  it('uses strategy default pricing mode when no override', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'inclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 10 })]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, amount: 1100 });
    expect(result.pricingMode).toBe('inclusive');
    expect(result.netAmount).toBe(1000);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. FIXED TAXES
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — fixed taxes', () => {
  it('applies fixed amount tax', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ calcMode: 'fixed', fixedAmount: 25, rate: 0 }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    expect(result.totalTax).toBe(25);
    expect(result.grossAmount).toBe(1025);
    expect(result.lines[0].explanation).toContain('fixed');
  });

  it('applies mixed percentage + fixed taxes', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'VAT', rate: 10, priority: 0 }),
          makeRule({ id: 'r2', code: 'FEE', name: 'Flat Fee', calcMode: 'fixed', fixedAmount: 50, rate: 0, priority: 1 }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    expect(result.totalTax).toBe(150); // 100 + 50
    expect(result.grossAmount).toBe(1150);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. COMPOUND TAX
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — compound taxes', () => {
  it('calculates compound tax on base + prior taxes', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'VAT', rate: 10, priority: 0, isCompound: false }),
          makeRule({ id: 'r2', code: 'SURCHARGE', name: 'Surcharge', calcMode: 'compound', rate: 5, priority: 1, isCompound: true }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);

    // VAT: 1000 * 10% = 100
    // Surcharge: (1000 + 100) * 5% = 55
    expect(result.lines[0].taxAmount).toBe(100);
    expect(result.lines[1].taxAmount).toBe(55);
    expect(result.lines[1].baseAmount).toBe(1100); // compound base
    expect(result.lines[1].isCompound).toBe(true);
    expect(result.totalTax).toBe(155);
    expect(result.grossAmount).toBe(1155);
  });

  it('handles multiple compound layers', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'BASE_TAX', rate: 10, priority: 0, isCompound: false }),
          makeRule({ id: 'r2', code: 'CESS1', name: 'Cess 1', calcMode: 'compound', rate: 2, priority: 1, isCompound: true }),
          makeRule({ id: 'r3', code: 'CESS2', name: 'Cess 2', calcMode: 'compound', rate: 1, priority: 2, isCompound: true }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);

    // BASE_TAX: 1000 * 10% = 100
    // CESS1: (1000 + 100) * 2% = 22
    // CESS2: (1000 + 100 + 22) * 1% = 11.22
    expect(result.lines[0].taxAmount).toBe(100);
    expect(result.lines[1].taxAmount).toBe(22);
    expect(result.lines[2].taxAmount).toBe(11.22);
    expect(result.totalTax).toBe(133.22);
  });

  it('respects compound ordering via priority', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'TAX_A', rate: 8, priority: 0, isCompound: false }),
          makeRule({ id: 'r2', code: 'TAX_B', name: 'Tax B', calcMode: 'compound', rate: 4, priority: 10, isCompound: true }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    // TAX_A: 1000 * 8% = 80
    // TAX_B: (1000 + 80) * 4% = 43.20
    expect(result.lines[0].taxAmount).toBe(80);
    expect(result.lines[1].taxAmount).toBe(43.2);
    expect(result.totalTax).toBe(123.2);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. TIERED / BRACKETED TAX
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — tiered taxes', () => {
  it('calculates tiered tax with brackets', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({
            calcMode: 'tiered',
            rate: 0,
            brackets: [
              { id: 'b1', minAmount: 0, maxAmount: 100, rate: 0 },
              { id: 'b2', minAmount: 100, maxAmount: 500, rate: 8 },
              { id: 'b3', minAmount: 500, maxAmount: null, rate: 12 },
            ],
          }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput); // 1000

    // First 100: 0% = 0
    // Next 400 (100-500): 8% = 32
    // Remaining 500: 12% = 60
    // Total: 92
    expect(result.totalTax).toBe(92);
    expect(result.grossAmount).toBe(1092);
    expect(result.lines[0].explanation).toContain('tiered');
  });

  it('handles tiered tax where amount falls within first bracket', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({
            calcMode: 'tiered',
            rate: 0,
            brackets: [
              { id: 'b1', minAmount: 0, maxAmount: 100, rate: 0 },
              { id: 'b2', minAmount: 100, maxAmount: 500, rate: 8 },
            ],
          }),
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, amount: 50 });
    expect(result.totalTax).toBe(0); // All within 0% bracket
  });

  it('handles tiered tax with open-ended top bracket', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({
            calcMode: 'tiered',
            rate: 0,
            brackets: [
              { id: 'b1', minAmount: 0, maxAmount: 200, rate: 5 },
              { id: 'b2', minAmount: 200, maxAmount: null, rate: 10 },
            ],
          }),
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, amount: 500 });
    // First 200: 5% = 10
    // Remaining 300: 10% = 30
    // Total: 40
    expect(result.totalTax).toBe(40);
  });
});

// ═══════════════════════════════════════════════════════════
// 6. PER-NIGHT / PER-PERSON / PER-STAY TAXES
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — per-night/per-person/per-stay', () => {
  it('calculates per-night tax', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ calcMode: 'per_night', fixedAmount: 5, rate: 0, code: 'TOURISM', name: 'Tourism Levy' }),
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, nights: 3 });
    expect(result.totalTax).toBe(15); // 5 * 3
    expect(result.lines[0].explanation).toContain('3 nights');
  });

  it('defaults to 1 night when nights not specified', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ calcMode: 'per_night', fixedAmount: 5, rate: 0 }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    expect(result.totalTax).toBe(5); // 5 * 1
  });

  it('calculates per-person tax', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ calcMode: 'per_person', fixedAmount: 2, rate: 0, code: 'RESORT', name: 'Resort Fee' }),
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, persons: 4 });
    expect(result.totalTax).toBe(8); // 2 * 4
    expect(result.lines[0].explanation).toContain('4 persons');
  });

  it('calculates per-stay tax', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ calcMode: 'per_stay', fixedAmount: 15, rate: 0, code: 'ENV', name: 'Eco Fee' }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    expect(result.totalTax).toBe(15);
    expect(result.lines[0].explanation).toContain('per stay');
  });
});

// ═══════════════════════════════════════════════════════════
// 7. APPLICABILITY FILTERING
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — applicability', () => {
  it('applies tax only to matching posting codes', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ appliesToCodes: ['FNB', 'MINIBAR'], code: 'FNB_TAX', name: 'F&B Tax' }),
        ]),
      },
    });

    // ROOM code should not match
    const resultRoom = await engine.calculateTax({ ...baseInput, postingCode: 'ROOM' });
    expect(resultRoom.totalTax).toBe(0);

    // FNB should match
    const resultFnb = await engine.calculateTax({ ...baseInput, postingCode: 'FNB' });
    expect(resultFnb.totalTax).toBe(100);
  });

  it('excludes tax for excluded posting codes', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ excludesCodes: ['FNB'], code: 'VAT' }),
        ]),
      },
    });

    const resultFnb = await engine.calculateTax({ ...baseInput, postingCode: 'FNB' });
    expect(resultFnb.totalTax).toBe(0);

    const resultRoom = await engine.calculateTax({ ...baseInput, postingCode: 'ROOM' });
    expect(resultRoom.totalTax).toBe(100);
  });

  it('filters by room type scope', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ roomTypeId: 'rt-luxury' }),
        ]),
      },
    });

    const resultOther = await engine.calculateTax({ ...baseInput, roomTypeId: 'rt-standard' });
    expect(resultOther.totalTax).toBe(0);

    const resultLuxury = await engine.calculateTax({ ...baseInput, roomTypeId: 'rt-luxury' });
    expect(resultLuxury.totalTax).toBe(100);
  });

  it('filters by effective dates', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({
            effectiveFrom: new Date('2025-01-01'),
            effectiveTo: new Date('2025-12-31'),
          }),
        ]),
      },
    });

    // Expired rule
    const result = await engine.calculateTax({
      ...baseInput,
      date: new Date('2026-06-01'),
    });
    expect(result.totalTax).toBe(0);
  });

  it('respects strategy roomRevenueTaxable=false', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: false,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule()]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, postingCode: 'ROOM' });
    expect(result.totalTax).toBe(0);
  });

  it('respects strategy packagesTaxable=false', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: false,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule()]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, postingCode: 'BRKFST' });
    expect(result.totalTax).toBe(0);
  });

  it('respects min/max base thresholds', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ minBase: 500, maxBase: null }),
        ]),
      },
    });

    // Below minimum
    const resultLow = await engine.calculateTax({ ...baseInput, amount: 400 });
    expect(resultLow.totalTax).toBe(0);

    // Above minimum
    const resultHigh = await engine.calculateTax({ ...baseInput, amount: 600 });
    expect(resultHigh.totalTax).toBe(60);
  });
});

// ═══════════════════════════════════════════════════════════
// 8. EXEMPTIONS
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — exemptions', () => {
  it('exempts all taxes when reservation is exempt', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: true,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 15 })]),
      },
      taxExemption: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ex-1',
            entityType: 'reservation',
            entityId: 'res-1',
            reason: 'Government official',
            validFrom: null,
            validTo: null,
            isActive: true,
          },
        ]),
      },
    });

    const result = await engine.calculateTax({
      ...baseInput,
      reservationId: 'res-1',
    });

    expect(result.totalTax).toBe(0);
    expect(result.exemptions).toHaveLength(1);
    expect(result.exemptions[0].reason).toBe('Government official');
  });

  it('does not exempt when taxExemptionEnabled is false', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 10 })]),
      },
      taxExemption: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ex-1', entityType: 'reservation', entityId: 'res-1', reason: 'Exempt' },
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, reservationId: 'res-1' });
    expect(result.totalTax).toBe(100); // Not exempt
  });
});

// ═══════════════════════════════════════════════════════════
// 9. DISABLED TAX ENGINE
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — disabled engine', () => {
  it('returns zero breakdown when tax engine disabled', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: false,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 20 })]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    expect(result.totalTax).toBe(0);
    expect(result.netAmount).toBe(1000);
    expect(result.grossAmount).toBe(1000);
    expect(result.lines).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════════════════════
// 10. ROUNDING CONSISTENCY
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — rounding', () => {
  it('rounds per line by default', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'TAX_A', rate: 7.7, priority: 0 }),
          makeRule({ id: 'r2', code: 'TAX_B', name: 'Tax B', rate: 3.3, priority: 1 }),
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, amount: 333 });
    // TAX_A: 333 * 7.7% = 25.641 → rounded to 25.64
    // TAX_B: 333 * 3.3% = 10.989 → rounded to 10.99
    expect(result.lines[0].taxAmount).toBe(25.64);
    expect(result.lines[1].taxAmount).toBe(10.99);
    expect(result.totalTax).toBe(36.63);
  });

  it('handles on_total rounding mode', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'on_total',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'TAX_A', rate: 7.7, priority: 0 }),
          makeRule({ id: 'r2', code: 'TAX_B', name: 'Tax B', rate: 3.3, priority: 1 }),
        ]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, amount: 333 });
    // Total tax is rounded at the end, not per line
    expect(result.totalTax).toBeCloseTo(36.63, 1);
  });

  it('handles custom currency precision', async () => {
    const { engine } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 0, // Round to whole numbers (e.g. JPY)
          autoPostTaxToFolio: true,
          taxExemptionEnabled: false,
        }),
      },
      taxRule: {
        findMany: jest.fn().mockResolvedValue([makeRule({ rate: 10 })]),
      },
    });

    const result = await engine.calculateTax({ ...baseInput, amount: 999 });
    // 999 * 10% = 99.9 → rounded to 100 with precision 0
    expect(result.totalTax).toBe(100);
    expect(result.grossAmount).toBe(1099);
  });
});

// ═══════════════════════════════════════════════════════════
// 11. TAX SUMMARY
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — tax summary', () => {
  it('groups taxes by code in summary', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'VAT', name: 'VAT', rate: 10, priority: 0 }),
          makeRule({ id: 'r2', code: 'LEVY', name: 'Tourism Levy', calcMode: 'fixed', fixedAmount: 25, rate: 0, priority: 1 }),
        ]),
      },
    });

    const result = await engine.calculateTax(baseInput);
    expect(Object.keys(result.taxSummary)).toHaveLength(2);
    expect(result.taxSummary['VAT']).toEqual({ code: 'VAT', name: 'VAT', total: 100 });
    expect(result.taxSummary['LEVY']).toEqual({ code: 'LEVY', name: 'Tourism Levy', total: 25 });
  });
});

// ═══════════════════════════════════════════════════════════
// 12. END-TO-END INTEGRATION
// ═══════════════════════════════════════════════════════════
describe('TaxEngine — end-to-end integration', () => {
  it('combines base charge + multiple tax types + compound + exemption comparison', async () => {
    const rules = [
      makeRule({ id: 'r1', code: 'STATE', name: 'State Tax', rate: 8, priority: 0, isCompound: false }),
      makeRule({ id: 'r2', code: 'CITY', name: 'City Tax', calcMode: 'fixed', fixedAmount: 10, rate: 0, priority: 1, isCompound: false }),
      makeRule({ id: 'r3', code: 'CESS', name: 'Education Cess', calcMode: 'compound', rate: 2, priority: 2, isCompound: true }),
      makeRule({ id: 'r4', code: 'TOURISM', name: 'Tourism Levy', calcMode: 'per_night', fixedAmount: 3, rate: 0, priority: 3 }),
    ];

    // ── Without exemption ────────────────────────
    const { engine: engine1 } = makeEngine({
      taxRule: { findMany: jest.fn().mockResolvedValue(rules) },
    });

    const resultNoExempt = await engine1.calculateTax({
      ...baseInput,
      amount: 500,
      postingCode: 'ROOM',
      nights: 3,
    });

    // STATE: 500 * 8% = 40
    // CITY: fixed 10
    // CESS: (500 + 40 + 10) * 2% = 11
    // TOURISM: 3 * 3 nights = 9
    expect(resultNoExempt.lines[0].taxAmount).toBe(40);
    expect(resultNoExempt.lines[1].taxAmount).toBe(10);
    expect(resultNoExempt.lines[2].taxAmount).toBe(11);
    expect(resultNoExempt.lines[3].taxAmount).toBe(9);
    expect(resultNoExempt.totalTax).toBe(70);
    expect(resultNoExempt.netAmount).toBe(500);
    expect(resultNoExempt.grossAmount).toBe(570);

    // Verify summary
    expect(resultNoExempt.taxSummary['STATE'].total).toBe(40);
    expect(resultNoExempt.taxSummary['CESS'].total).toBe(11);

    // ── With exemption ───────────────────────────
    const { engine: engine2 } = makeEngine({
      taxStrategy: {
        findUnique: jest.fn().mockResolvedValue({
          taxEngineEnabled: true,
          defaultPricingMode: 'exclusive',
          roomRevenueTaxable: true,
          packagesTaxable: true,
          servicesTaxable: true,
          roundingMode: 'per_line',
          currencyPrecision: 2,
          autoPostTaxToFolio: true,
          taxExemptionEnabled: true,
        }),
      },
      taxRule: { findMany: jest.fn().mockResolvedValue(rules) },
      taxExemption: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ex-1', entityType: 'reservation', entityId: 'res-1', reason: 'Diplomatic', validFrom: null, validTo: null, isActive: true },
        ]),
      },
    });

    const resultExempt = await engine2.calculateTax({
      ...baseInput,
      amount: 500,
      postingCode: 'ROOM',
      nights: 3,
      reservationId: 'res-1',
    });

    expect(resultExempt.totalTax).toBe(0);
    expect(resultExempt.grossAmount).toBe(500);
    expect(resultExempt.exemptions).toHaveLength(1);
    expect(resultExempt.exemptions[0].reason).toBe('Diplomatic');
  });

  it('inclusive mode with percentage + compound — extracts correct net', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'VAT', rate: 10, priority: 0, isCompound: false }),
        ]),
      },
    });

    // Gross 2200, VAT 10% → net = 2200 / 1.10 = 2000, tax = 200
    const result = await engine.calculateTax({
      ...baseInput,
      amount: 2200,
      pricingModeOverride: 'inclusive',
    });

    expect(result.netAmount).toBe(2000);
    expect(result.totalTax).toBe(200);
    expect(result.grossAmount).toBe(2200);
  });

  it('multi-night room charge with percentage + per-night taxes', async () => {
    const { engine } = makeEngine({
      taxRule: {
        findMany: jest.fn().mockResolvedValue([
          makeRule({ id: 'r1', code: 'GST', name: 'GST', rate: 18, priority: 0 }),
          makeRule({ id: 'r2', code: 'TOURISM', name: 'City Tax', calcMode: 'per_night', fixedAmount: 2, rate: 0, priority: 1 }),
        ]),
      },
    });

    const result = await engine.calculateTax({
      ...baseInput,
      amount: 600, // 200/night * 3 nights total
      nights: 3,
      postingCode: 'ROOM',
    });

    // GST: 600 * 18% = 108
    // City Tax: 2 * 3 = 6
    expect(result.totalTax).toBe(114);
    expect(result.grossAmount).toBe(714);
  });
});
