import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// ── Rounding ─────────────────────────────────────────────
function roundTo(n: number, precision: number): number {
  const factor = Math.pow(10, precision);
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

// ── Result types ─────────────────────────────────────────

export interface TaxLineResult {
  taxRuleId: string;
  taxCode: string;
  taxName: string;
  calcMode: string;
  rate: number;
  baseAmount: number;
  taxAmount: number;
  isCompound: boolean;
  explanation: string;
}

export interface TaxBreakdown {
  netAmount: number;
  grossAmount: number;
  totalTax: number;
  pricingMode: 'exclusive' | 'inclusive';
  lines: TaxLineResult[];
  exemptions: TaxExemptionInfo[];
  taxSummary: Record<string, { code: string; name: string; total: number }>;
}

export interface TaxExemptionInfo {
  exemptionId: string;
  reason: string;
  taxCodesExempted: string[];
}

export interface TaxInput {
  propertyId: string;
  amount: number;
  postingCode: string;
  nights?: number;
  persons?: number;
  roomTypeId?: string;
  ratePlanId?: string;
  reservationId?: string;
  guestProfileId?: string;
  companyAccountId?: string;
  date?: Date;
  pricingModeOverride?: 'exclusive' | 'inclusive';
}

@Injectable()
export class TaxEngineService {
  private readonly logger = new Logger(TaxEngineService.name);

  constructor(private readonly prisma: PrismaService) {}

  private get taxRuleModel() { return (this.prisma as any).taxRule; }
  private get taxBracketModel() { return (this.prisma as any).taxBracket; }
  private get taxStrategyModel() { return (this.prisma as any).taxStrategy; }
  private get taxExemptionModel() { return (this.prisma as any).taxExemption; }

  /**
   * Core tax calculation entry point.
   *
   * Formulas:
   * - Exclusive percentage: tax = base * rate / 100
   * - Inclusive percentage: net = gross / (1 + rate/100), tax = gross - net
   * - Compound: tax = (base + prior_taxes) * rate / 100
   * - Tiered: per-bracket calculation on base amount
   * - Fixed/per_night/per_person/per_stay: flat amounts
   */
  async calculateTax(input: TaxInput): Promise<TaxBreakdown> {
    const strategy = await this.loadStrategy(input.propertyId);

    // If tax engine disabled, return zero breakdown
    if (!strategy.taxEngineEnabled) {
      return this.zeroBreakdown(input.amount, 'exclusive');
    }

    const pricingMode = input.pricingModeOverride ?? strategy.defaultPricingMode ?? 'exclusive';
    const precision = strategy.currencyPrecision ?? 2;
    const roundingMode = strategy.roundingMode ?? 'per_line';

    // Load applicable rules
    const rules = await this.loadApplicableRules(input, strategy);

    // Load exemptions
    const exemptions = strategy.taxExemptionEnabled
      ? await this.loadExemptions(input)
      : [];

    const exemptedCodes = new Set<string>();
    const exemptionInfos: TaxExemptionInfo[] = [];
    for (const ex of exemptions) {
      exemptedCodes.add('*'); // full exemption for now
      exemptionInfos.push({
        exemptionId: ex.id,
        reason: ex.reason ?? 'Tax exempt',
        taxCodesExempted: ['*'],
      });
    }

    if (exemptedCodes.has('*') && exemptions.length > 0) {
      // Fully exempt — return zero taxes
      const netAmount = pricingMode === 'inclusive' ? input.amount : input.amount;
      return {
        netAmount: roundTo(netAmount, precision),
        grossAmount: roundTo(netAmount, precision),
        totalTax: 0,
        pricingMode,
        lines: [],
        exemptions: exemptionInfos,
        taxSummary: {},
      };
    }

    // Sort rules by priority ascending (lower number = applied first)
    rules.sort((a: any, b: any) => a.priority - b.priority);

    if (pricingMode === 'inclusive') {
      return this.calculateInclusive(input, rules, precision, roundingMode, exemptionInfos);
    } else {
      return this.calculateExclusive(input, rules, precision, roundingMode, exemptionInfos);
    }
  }

  /**
   * Exclusive: taxes added on top of base amount.
   */
  private async calculateExclusive(
    input: TaxInput,
    rules: any[],
    precision: number,
    roundingMode: string,
    exemptionInfos: TaxExemptionInfo[],
  ): Promise<TaxBreakdown> {
    const baseAmount = input.amount;
    const lines: TaxLineResult[] = [];
    let cumulativeTax = 0;

    for (const rule of rules) {
      const taxAmount = this.computeTaxForRule(rule, baseAmount, cumulativeTax, input, precision, roundingMode);
      const rounded = roundingMode === 'per_line' ? roundTo(taxAmount, precision) : taxAmount;

      lines.push({
        taxRuleId: rule.id,
        taxCode: rule.code,
        taxName: rule.name,
        calcMode: rule.calcMode,
        rate: Number(rule.rate),
        baseAmount: rule.isCompound ? roundTo(baseAmount + cumulativeTax, precision) : roundTo(baseAmount, precision),
        taxAmount: roundTo(rounded, precision),
        isCompound: rule.isCompound,
        explanation: this.buildExplanation(rule, baseAmount, cumulativeTax, rounded, input),
      });

      cumulativeTax += rounded;
    }

    const totalTax = roundingMode === 'on_total'
      ? roundTo(lines.reduce((s, l) => s + l.taxAmount, 0), precision)
      : roundTo(cumulativeTax, precision);

    return {
      netAmount: roundTo(baseAmount, precision),
      grossAmount: roundTo(baseAmount + totalTax, precision),
      totalTax: roundTo(totalTax, precision),
      pricingMode: 'exclusive',
      lines,
      exemptions: exemptionInfos,
      taxSummary: this.buildSummary(lines),
    };
  }

  /**
   * Inclusive: taxes extracted from gross amount.
   * For simple percentage taxes: net = gross / (1 + sum_of_rates/100)
   * For compound/mixed: iterative back-calculation.
   */
  private async calculateInclusive(
    input: TaxInput,
    rules: any[],
    precision: number,
    roundingMode: string,
    exemptionInfos: TaxExemptionInfo[],
  ): Promise<TaxBreakdown> {
    const grossAmount = input.amount;

    // Calculate combined effective rate for simple percentage taxes
    let simpleRateSum = 0;
    let hasComplex = false;

    for (const rule of rules) {
      if (rule.calcMode === 'percentage' && !rule.isCompound) {
        simpleRateSum += Number(rule.rate);
      } else {
        hasComplex = true;
      }
    }

    let netAmount: number;
    if (!hasComplex) {
      // Simple case: net = gross / (1 + totalRate/100)
      netAmount = grossAmount / (1 + simpleRateSum / 100);
    } else {
      // Iterative: start with estimate, refine
      netAmount = grossAmount;
      for (let i = 0; i < 10; i++) {
        let estimatedTax = 0;
        let cumTax = 0;
        for (const rule of rules) {
          const t = this.computeTaxForRule(rule, netAmount, cumTax, input, precision, 'per_line');
          estimatedTax += t;
          cumTax += t;
        }
        netAmount = grossAmount - estimatedTax;
      }
    }

    netAmount = roundTo(netAmount, precision);

    // Now compute taxes on the net amount exclusively for the breakdown
    const lines: TaxLineResult[] = [];
    let cumulativeTax = 0;

    for (const rule of rules) {
      const taxAmount = this.computeTaxForRule(rule, netAmount, cumulativeTax, input, precision, roundingMode);
      const rounded = roundingMode === 'per_line' ? roundTo(taxAmount, precision) : taxAmount;

      lines.push({
        taxRuleId: rule.id,
        taxCode: rule.code,
        taxName: rule.name,
        calcMode: rule.calcMode,
        rate: Number(rule.rate),
        baseAmount: rule.isCompound ? roundTo(netAmount + cumulativeTax, precision) : roundTo(netAmount, precision),
        taxAmount: roundTo(rounded, precision),
        isCompound: rule.isCompound,
        explanation: this.buildExplanation(rule, netAmount, cumulativeTax, rounded, input),
      });

      cumulativeTax += rounded;
    }

    const totalTax = roundingMode === 'on_total'
      ? roundTo(lines.reduce((s, l) => s + l.taxAmount, 0), precision)
      : roundTo(cumulativeTax, precision);

    return {
      netAmount,
      grossAmount: roundTo(grossAmount, precision),
      totalTax: roundTo(totalTax, precision),
      pricingMode: 'inclusive',
      lines,
      exemptions: exemptionInfos,
      taxSummary: this.buildSummary(lines),
    };
  }

  /**
   * Compute tax amount for a single rule given the base and cumulative prior taxes.
   */
  private computeTaxForRule(
    rule: any,
    baseAmount: number,
    priorTaxes: number,
    input: TaxInput,
    precision: number,
    _roundingMode: string,
  ): number {
    const taxableBase = rule.isCompound ? baseAmount + priorTaxes : baseAmount;

    // Apply min/max base thresholds
    if (rule.minBase && taxableBase < Number(rule.minBase)) return 0;
    if (rule.maxBase && taxableBase > Number(rule.maxBase)) return 0;

    switch (rule.calcMode) {
      case 'percentage':
      case 'compound':
        return taxableBase * Number(rule.rate) / 100;

      case 'fixed':
        return Number(rule.fixedAmount);

      case 'per_night':
        return Number(rule.fixedAmount) * (input.nights ?? 1);

      case 'per_person':
        return Number(rule.fixedAmount) * (input.persons ?? 1);

      case 'per_stay':
        return Number(rule.fixedAmount);

      case 'tiered':
        return this.computeTieredTax(rule, taxableBase);

      default:
        return 0;
    }
  }

  /**
   * Tiered/bracketed tax: apply different rates to different portions of the base.
   */
  private computeTieredTax(rule: any, baseAmount: number): number {
    const brackets = (rule.brackets ?? []).sort(
      (a: any, b: any) => Number(a.minAmount) - Number(b.minAmount),
    );

    let tax = 0;
    let remaining = baseAmount;

    for (const bracket of brackets) {
      const bracketMin = Number(bracket.minAmount);
      const bracketMax = bracket.maxAmount ? Number(bracket.maxAmount) : Infinity;
      const bracketRate = Number(bracket.rate);

      if (remaining <= 0) break;

      const bracketWidth = bracketMax === Infinity ? remaining : bracketMax - bracketMin;
      const taxable = Math.min(remaining, bracketWidth);

      if (taxable > 0) {
        tax += taxable * bracketRate / 100;
        remaining -= taxable;
      }
    }

    return tax;
  }

  // ── Helpers ─────────────────────────────────────────────

  private async loadStrategy(propertyId: string) {
    const strat = await this.taxStrategyModel.findUnique?.({ where: { propertyId } })
      .catch(() => null);
    return {
      taxEngineEnabled: strat?.taxEngineEnabled ?? true,
      defaultPricingMode: strat?.defaultPricingMode ?? 'exclusive',
      roomRevenueTaxable: strat?.roomRevenueTaxable ?? true,
      packagesTaxable: strat?.packagesTaxable ?? true,
      servicesTaxable: strat?.servicesTaxable ?? true,
      roundingMode: strat?.roundingMode ?? 'per_line',
      currencyPrecision: strat?.currencyPrecision ?? 2,
      autoPostTaxToFolio: strat?.autoPostTaxToFolio ?? true,
      taxExemptionEnabled: strat?.taxExemptionEnabled ?? false,
    };
  }

  private async loadApplicableRules(input: TaxInput, strategy: any) {
    const today = input.date ?? new Date();

    const rules = await this.taxRuleModel.findMany({
      where: {
        propertyId: input.propertyId,
        isActive: true,
        OR: [
          { effectiveFrom: null },
          { effectiveFrom: { lte: today } },
        ],
      },
      include: { brackets: true },
      orderBy: { priority: 'asc' },
    });

    // Filter by effective end date, applicability, and strategy flags
    return rules.filter((r: any) => {
      // Effective end date
      if (r.effectiveTo && new Date(r.effectiveTo) < today) return false;

      // Applicability by posting code
      if (r.appliesToCodes?.length > 0 && !r.appliesToCodes.includes(input.postingCode)) {
        return false;
      }
      if (r.excludesCodes?.length > 0 && r.excludesCodes.includes(input.postingCode)) {
        return false;
      }

      // Room type scope
      if (r.roomTypeId && r.roomTypeId !== input.roomTypeId) return false;

      // Rate plan scope
      if (r.ratePlanId && r.ratePlanId !== input.ratePlanId) return false;

      // Strategy-level category filtering
      const roomCodes = ['ROOM', 'ROOM_CHARGE', 'ACCOM'];
      const pkgCodes = ['PKG', 'PACKAGE', 'ADDON', 'BRKFST', 'PARKING', 'TRANSFER', 'EXTRA_BED'];
      const svcCodes = ['SVC', 'SERVICE', 'LAUNDRY', 'MINIBAR', 'FNB'];

      if (!strategy.roomRevenueTaxable && roomCodes.includes(input.postingCode)) return false;
      if (!strategy.packagesTaxable && pkgCodes.includes(input.postingCode)) return false;
      if (!strategy.servicesTaxable && svcCodes.includes(input.postingCode)) return false;

      return true;
    });
  }

  private async loadExemptions(input: TaxInput) {
    const today = input.date ?? new Date();

    const conditions: any[] = [];
    if (input.reservationId) {
      conditions.push({ entityType: 'reservation', entityId: input.reservationId });
    }
    if (input.guestProfileId) {
      conditions.push({ entityType: 'guest', entityId: input.guestProfileId });
    }
    if (input.companyAccountId) {
      conditions.push({ entityType: 'company', entityId: input.companyAccountId });
    }

    if (conditions.length === 0) return [];

    const exemptions = await this.taxExemptionModel.findMany({
      where: {
        propertyId: input.propertyId,
        isActive: true,
        OR: conditions,
      },
    });

    // Filter by validity dates
    return exemptions.filter((ex: any) => {
      if (ex.validFrom && new Date(ex.validFrom) > today) return false;
      if (ex.validTo && new Date(ex.validTo) < today) return false;
      return true;
    });
  }

  private buildExplanation(
    rule: any,
    baseAmount: number,
    priorTaxes: number,
    taxAmount: number,
    input: TaxInput,
  ): string {
    const base = rule.isCompound ? baseAmount + priorTaxes : baseAmount;

    switch (rule.calcMode) {
      case 'percentage':
      case 'compound':
        return `${rule.name}: ${Number(rule.rate)}% on ${base.toFixed(2)}${rule.isCompound ? ' (compound)' : ''} = ${taxAmount.toFixed(2)}`;
      case 'fixed':
        return `${rule.name}: fixed ${Number(rule.fixedAmount).toFixed(2)}`;
      case 'per_night':
        return `${rule.name}: ${Number(rule.fixedAmount).toFixed(2)} × ${input.nights ?? 1} nights = ${taxAmount.toFixed(2)}`;
      case 'per_person':
        return `${rule.name}: ${Number(rule.fixedAmount).toFixed(2)} × ${input.persons ?? 1} persons = ${taxAmount.toFixed(2)}`;
      case 'per_stay':
        return `${rule.name}: ${Number(rule.fixedAmount).toFixed(2)} per stay`;
      case 'tiered':
        return `${rule.name}: tiered tax on ${base.toFixed(2)} = ${taxAmount.toFixed(2)}`;
      default:
        return `${rule.name}: ${taxAmount.toFixed(2)}`;
    }
  }

  private buildSummary(lines: TaxLineResult[]): Record<string, { code: string; name: string; total: number }> {
    const summary: Record<string, { code: string; name: string; total: number }> = {};
    for (const line of lines) {
      if (!summary[line.taxCode]) {
        summary[line.taxCode] = { code: line.taxCode, name: line.taxName, total: 0 };
      }
      summary[line.taxCode].total = roundTo(summary[line.taxCode].total + line.taxAmount, 2);
    }
    return summary;
  }

  private zeroBreakdown(amount: number, mode: 'exclusive' | 'inclusive'): TaxBreakdown {
    return {
      netAmount: roundTo(amount, 2),
      grossAmount: roundTo(amount, 2),
      totalTax: 0,
      pricingMode: mode,
      lines: [],
      exemptions: [],
      taxSummary: {},
    };
  }
}
