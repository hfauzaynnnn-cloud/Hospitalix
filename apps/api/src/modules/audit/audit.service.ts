import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEventInput {
  actorId?: string | null;
  propertyId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async recordEvent(input: AuditEventInput) {
    await this.prisma.domainEvent.create({
      data: {
        id: crypto.randomUUID(),
        actorId: input.actorId ?? null,
        propertyId: input.propertyId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        beforeState: input.beforeState ?? null,
        afterState: input.afterState ?? null,
        ipAddress: input.ipAddress ?? null,
      },
    });
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditActionType, Prisma } from '@hospitalix/prisma';

export interface AuditLogDto {
  actorId?: string;
  propertyId?: string;
  action: AuditActionType;
  entityType: string;
  entityId: string;
  before?: object | null;
  after?: object | null;
  reason?: string;
  source?: string;
  ipAddress?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(dto: AuditLogDto): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: dto.actorId,
          propertyId: dto.propertyId,
          action: dto.action,
          entityType: dto.entityType,
          entityId: dto.entityId,
          before: dto.before as Prisma.JsonObject,
          after: dto.after as Prisma.JsonObject,
          reason: dto.reason,
          source: dto.source || 'API',
          ipAddress: dto.ipAddress,
        },
      });
    } catch (err) {
      // Never allow audit failures to break the main flow
      this.logger.error(`Failed to write audit log: ${err}`);
    }
  }

  async query(propertyId: string, filters: {
    action?: AuditActionType;
    entityType?: string;
    entityId?: string;
    actorId?: string;
    page?: number;
    limit?: number;
  }) {
    const { page = 1, limit = 50 } = filters;
    const where: any = { propertyId };

    if (filters.action) where.action = filters.action;
    if (filters.entityType) where.entityType = filters.entityType;
    if (filters.entityId) where.entityId = filters.entityId;
    if (filters.actorId) where.actorId = filters.actorId;

    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { data, total, page, limit };
  }
}
