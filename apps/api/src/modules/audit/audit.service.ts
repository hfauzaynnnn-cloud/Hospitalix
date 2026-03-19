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
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId ?? null,
          propertyId: input.propertyId ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          before: (input.beforeState as any) ?? null,
          after: (input.afterState as any) ?? null,
          ipAddress: input.ipAddress ?? null,
          source: 'API',
        },
      });
    } catch {
      // Never allow audit failures to break the main flow
    }
  }
}
