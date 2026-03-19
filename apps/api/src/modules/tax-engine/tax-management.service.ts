import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class TaxManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private get taxRuleModel() { return (this.prisma as any).taxRule; }
  private get taxBracketModel() { return (this.prisma as any).taxBracket; }
  private get taxStrategyModel() { return (this.prisma as any).taxStrategy; }
  private get taxExemptionModel() { return (this.prisma as any).taxExemption; }

  // ── Tax Rules ───────────────────────────────────────────

  async createTaxRule(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;

    if (dto.effectiveFrom && dto.effectiveTo && new Date(dto.effectiveTo) < new Date(dto.effectiveFrom)) {
      throw new BadRequestException({ code: 'TAX_001', message: 'effectiveTo must be >= effectiveFrom' });
    }
    if (dto.calcMode === 'percentage' || dto.calcMode === 'compound') {
      if (dto.rate === undefined || dto.rate === null) {
        throw new BadRequestException({ code: 'TAX_002', message: 'rate is required for percentage/compound tax' });
      }
    }
    if (['fixed', 'per_night', 'per_person', 'per_stay'].includes(dto.calcMode)) {
      if (dto.fixedAmount === undefined || dto.fixedAmount === null) {
        throw new BadRequestException({ code: 'TAX_003', message: 'fixedAmount is required for fixed/per_night/per_person/per_stay tax' });
      }
    }

    const record = await this.taxRuleModel.create({
      data: {
        propertyId: params.propertyId,
        code: dto.code,
        name: dto.name,
        calcMode: dto.calcMode,
        rate: dto.rate ?? 0,
        fixedAmount: dto.fixedAmount ?? 0,
        priority: dto.priority ?? 0,
        isCompound: dto.isCompound ?? false,
        isActive: dto.isActive ?? true,
        effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : null,
        effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
        appliesToCodes: dto.appliesToCodes ?? [],
        excludesCodes: dto.excludesCodes ?? [],
        roomTypeId: dto.roomTypeId ?? null,
        ratePlanId: dto.ratePlanId ?? null,
        minBase: dto.minBase ?? null,
        maxBase: dto.maxBase ?? null,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_RULE_CREATED',
      entityType: 'tax_rule',
      entityId: record.id,
      afterState: record as any,
    });

    return record;
  }

  async updateTaxRule(params: {
    id: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.taxRuleModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Tax rule not found');

    const data: any = {};
    const fields = [
      'name', 'calcMode', 'rate', 'fixedAmount', 'priority',
      'isCompound', 'isActive', 'appliesToCodes', 'excludesCodes',
      'roomTypeId', 'ratePlanId', 'minBase', 'maxBase',
    ];
    for (const f of fields) {
      if (params.dto[f] !== undefined) data[f] = params.dto[f];
    }
    if (params.dto.effectiveFrom !== undefined) data.effectiveFrom = params.dto.effectiveFrom ? new Date(params.dto.effectiveFrom) : null;
    if (params.dto.effectiveTo !== undefined) data.effectiveTo = params.dto.effectiveTo ? new Date(params.dto.effectiveTo) : null;

    const updated = await this.taxRuleModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_RULE_UPDATED',
      entityType: 'tax_rule',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteTaxRule(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.taxRuleModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Tax rule not found');

    await this.taxRuleModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_RULE_DELETED',
      entityType: 'tax_rule',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listTaxRules(propertyId: string) {
    return this.taxRuleModel.findMany({
      where: { propertyId },
      include: { brackets: { orderBy: { minAmount: 'asc' } } },
      orderBy: { priority: 'asc' },
    });
  }

  // ── Tax Brackets ────────────────────────────────────────

  async createTaxBracket(params: {
    taxRuleId: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const rule = await this.taxRuleModel.findFirst({
      where: { id: params.taxRuleId, propertyId: params.propertyId },
    });
    if (!rule) throw new NotFoundException('Tax rule not found');

    if (rule.calcMode !== 'tiered') {
      throw new BadRequestException({ code: 'TAX_010', message: 'Brackets can only be added to tiered tax rules' });
    }
    if (params.dto.maxAmount !== undefined && params.dto.maxAmount !== null && params.dto.maxAmount <= params.dto.minAmount) {
      throw new BadRequestException({ code: 'TAX_011', message: 'maxAmount must be > minAmount' });
    }

    const bracket = await this.taxBracketModel.create({
      data: {
        taxRuleId: params.taxRuleId,
        minAmount: params.dto.minAmount,
        maxAmount: params.dto.maxAmount ?? null,
        rate: params.dto.rate,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_BRACKET_CREATED',
      entityType: 'tax_bracket',
      entityId: bracket.id,
      afterState: bracket as any,
    });

    return bracket;
  }

  async deleteTaxBracket(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const bracket = await this.taxBracketModel.findUnique({ where: { id: params.id } });
    if (!bracket) throw new NotFoundException('Tax bracket not found');

    // Verify ownership via rule
    const rule = await this.taxRuleModel.findFirst({
      where: { id: bracket.taxRuleId, propertyId: params.propertyId },
    });
    if (!rule) throw new NotFoundException('Tax bracket not found for this property');

    await this.taxBracketModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_BRACKET_DELETED',
      entityType: 'tax_bracket',
      entityId: params.id,
      beforeState: bracket as any,
    });

    return { deleted: true };
  }

  // ── Tax Strategy ────────────────────────────────────────

  async getTaxStrategy(propertyId: string) {
    const strat = await this.taxStrategyModel.findUnique?.({ where: { propertyId } })
      .catch(() => null);
    return strat ?? {
      propertyId,
      taxEngineEnabled: true,
      defaultPricingMode: 'exclusive',
      roomRevenueTaxable: true,
      packagesTaxable: true,
      servicesTaxable: true,
      roundingMode: 'per_line',
      currencyPrecision: 2,
      autoPostTaxToFolio: true,
      taxExemptionEnabled: false,
    };
  }

  async updateTaxStrategy(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const before = await this.getTaxStrategy(params.propertyId);

    const updateData: any = {};
    const fields = [
      'taxEngineEnabled', 'defaultPricingMode', 'roomRevenueTaxable',
      'packagesTaxable', 'servicesTaxable', 'roundingMode',
      'currencyPrecision', 'autoPostTaxToFolio', 'taxExemptionEnabled',
    ];
    for (const f of fields) {
      if (params.dto[f] !== undefined) updateData[f] = params.dto[f];
    }

    const updated = await this.taxStrategyModel.upsert({
      where: { propertyId: params.propertyId },
      update: updateData,
      create: {
        propertyId: params.propertyId,
        ...updateData,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_STRATEGY_UPDATED',
      entityType: 'tax_strategy',
      entityId: params.propertyId,
      beforeState: before as any,
      afterState: updated as any,
    });

    return updated;
  }

  // ── Tax Exemptions ──────────────────────────────────────

  async createTaxExemption(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;

    if (dto.validFrom && dto.validTo && new Date(dto.validTo) < new Date(dto.validFrom)) {
      throw new BadRequestException({ code: 'TAX_020', message: 'validTo must be >= validFrom' });
    }

    const record = await this.taxExemptionModel.create({
      data: {
        propertyId: params.propertyId,
        exemptionType: dto.exemptionType,
        entityType: dto.entityType,
        entityId: dto.entityId ?? null,
        reason: dto.reason ?? null,
        certificateRef: dto.certificateRef ?? null,
        validFrom: dto.validFrom ? new Date(dto.validFrom) : null,
        validTo: dto.validTo ? new Date(dto.validTo) : null,
        notes: dto.notes ?? null,
        isActive: dto.isActive ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_EXEMPTION_CREATED',
      entityType: 'tax_exemption',
      entityId: record.id,
      afterState: record as any,
    });

    return record;
  }

  async updateTaxExemption(params: {
    id: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.taxExemptionModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Tax exemption not found');

    const data: any = {};
    const fields = ['exemptionType', 'entityType', 'entityId', 'reason', 'certificateRef', 'notes', 'isActive'];
    for (const f of fields) {
      if (params.dto[f] !== undefined) data[f] = params.dto[f];
    }
    if (params.dto.validFrom !== undefined) data.validFrom = params.dto.validFrom ? new Date(params.dto.validFrom) : null;
    if (params.dto.validTo !== undefined) data.validTo = params.dto.validTo ? new Date(params.dto.validTo) : null;

    const updated = await this.taxExemptionModel.update({
      where: { id: params.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_EXEMPTION_UPDATED',
      entityType: 'tax_exemption',
      entityId: updated.id,
      beforeState: existing as any,
      afterState: updated as any,
    });

    return updated;
  }

  async deleteTaxExemption(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const existing = await this.taxExemptionModel.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!existing) throw new NotFoundException('Tax exemption not found');

    await this.taxExemptionModel.delete({ where: { id: params.id } });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'TAX_EXEMPTION_DELETED',
      entityType: 'tax_exemption',
      entityId: params.id,
      beforeState: existing as any,
    });

    return { deleted: true };
  }

  async listTaxExemptions(propertyId: string) {
    return this.taxExemptionModel.findMany({
      where: { propertyId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ── Tax Reporting ───────────────────────────────────────

  async getTaxSummary(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }) {
    // Query folio postings that are tax postings within date range
    const taxPostings = await this.prisma.folioPosting.findMany({
      where: {
        folio: { propertyId: params.propertyId },
        code: { startsWith: 'TAX_' },
        isVoid: false,
        businessDate: {
          gte: new Date(params.startDate),
          lte: new Date(params.endDate),
        },
      },
    });

    const byCode: Record<string, { code: string; totalAmount: number; count: number }> = {};
    let totalTaxCollected = 0;

    for (const p of taxPostings) {
      const code = p.code;
      if (!byCode[code]) {
        byCode[code] = { code, totalAmount: 0, count: 0 };
      }
      byCode[code].totalAmount += Number(p.amount);
      byCode[code].count++;
      totalTaxCollected += Number(p.amount);
    }

    // Query non-tax charge postings for taxable revenue
    const chargePostings = await this.prisma.folioPosting.findMany({
      where: {
        folio: { propertyId: params.propertyId },
        type: 'charge',
        code: { not: { startsWith: 'TAX_' } },
        isVoid: false,
        businessDate: {
          gte: new Date(params.startDate),
          lte: new Date(params.endDate),
        },
      },
    });

    const totalTaxableRevenue = chargePostings.reduce((s, p) => s + Number(p.amount), 0);

    return {
      startDate: params.startDate,
      endDate: params.endDate,
      totalTaxCollected: Math.round(totalTaxCollected * 100) / 100,
      totalTaxableRevenue: Math.round(totalTaxableRevenue * 100) / 100,
      taxByCode: Object.values(byCode),
    };
  }
}
