import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export interface ConflictListParams {
  propertyId: string;
  channelId?: string;
  status?: string;
  conflictType?: string;
  limit?: number;
  offset?: number;
}

export interface ResolveConflictParams {
  conflictId: string;
  propertyId: string;
  resolution: string;
  action: 'resolve' | 'ignore' | 'auto_resolve';
  actorUserId: string;
}

/**
 * ChannelConflictService — CRUD and resolution for channel sync conflicts.
 *
 * Conflicts are created by ChannelInboundService when inbound events
 * can't be cleanly applied (e.g., modification after checkout, unmapped
 * room type, overbooking). Staff can review, resolve, or ignore them.
 */
@Injectable()
export class ChannelConflictService {
  private readonly logger = new Logger(ChannelConflictService.name);

  private get conflictModel() {
    return (this.prisma as any).channelConflict;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── List conflicts ─────────────────────────────────────────

  async listConflicts(params: ConflictListParams) {
    const where: Record<string, any> = {
      propertyId: params.propertyId,
    };

    if (params.channelId) where.channelId = params.channelId;
    if (params.status) where.status = params.status;
    if (params.conflictType) where.conflictType = params.conflictType;

    const [conflicts, total] = await Promise.all([
      this.conflictModel.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params.limit ?? 50,
        skip: params.offset ?? 0,
        include: { channel: { select: { id: true, channelCode: true, name: true } } },
      }),
      this.conflictModel.count({ where }),
    ]);

    return { conflicts, total };
  }

  // ── Get single conflict ────────────────────────────────────

  async getConflict(conflictId: string, propertyId: string) {
    const conflict = await this.conflictModel.findFirst({
      where: { id: conflictId, propertyId },
      include: { channel: { select: { id: true, channelCode: true, name: true } } },
    });

    if (!conflict) {
      throw new NotFoundException({
        code: 'CONFLICT_001',
        message: 'Conflict not found',
      });
    }

    return conflict;
  }

  // ── Resolve conflict ───────────────────────────────────────

  async resolveConflict(params: ResolveConflictParams) {
    const conflict = await this.conflictModel.findFirst({
      where: { id: params.conflictId, propertyId: params.propertyId },
    });

    if (!conflict) {
      throw new NotFoundException({
        code: 'CONFLICT_001',
        message: 'Conflict not found',
      });
    }

    if (conflict.status !== 'OPEN') {
      throw new BadRequestException({
        code: 'CONFLICT_002',
        message: `Conflict is already in status '${conflict.status}'. Only OPEN conflicts can be resolved.`,
      });
    }

    const statusMap: Record<string, string> = {
      resolve: 'RESOLVED',
      ignore: 'IGNORED',
      auto_resolve: 'AUTO_RESOLVED',
    };

    const newStatus = statusMap[params.action] ?? 'RESOLVED';

    const updated = await this.conflictModel.update({
      where: { id: params.conflictId },
      data: {
        status: newStatus,
        resolution: params.resolution,
        resolvedByUserId: params.actorUserId,
        resolvedAt: new Date(),
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_CONFLICT_RESOLVED',
      entityType: 'channel_conflict',
      entityId: params.conflictId,
      beforeState: { status: conflict.status },
      afterState: {
        status: newStatus,
        resolution: params.resolution,
        action: params.action,
      },
      ipAddress: null,
    });

    this.logger.log(
      `Conflict ${params.conflictId} resolved as ${newStatus} by ${params.actorUserId}`,
    );

    return updated;
  }

  // ── Bulk resolve ───────────────────────────────────────────

  async bulkResolve(params: {
    conflictIds: string[];
    propertyId: string;
    resolution: string;
    action: 'resolve' | 'ignore';
    actorUserId: string;
  }) {
    const results: Array<{ conflictId: string; success: boolean; error?: string }> = [];

    for (const conflictId of params.conflictIds) {
      try {
        await this.resolveConflict({
          conflictId,
          propertyId: params.propertyId,
          resolution: params.resolution,
          action: params.action,
          actorUserId: params.actorUserId,
        });
        results.push({ conflictId, success: true });
      } catch (err: any) {
        results.push({ conflictId, success: false, error: err.message });
      }
    }

    return {
      total: params.conflictIds.length,
      resolved: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  }

  // ── Summary counts ─────────────────────────────────────────

  async getConflictSummary(propertyId: string, channelId?: string) {
    const where: Record<string, any> = { propertyId };
    if (channelId) where.channelId = channelId;

    const [open, resolved, ignored, autoResolved, total] = await Promise.all([
      this.conflictModel.count({ where: { ...where, status: 'OPEN' } }),
      this.conflictModel.count({ where: { ...where, status: 'RESOLVED' } }),
      this.conflictModel.count({ where: { ...where, status: 'IGNORED' } }),
      this.conflictModel.count({ where: { ...where, status: 'AUTO_RESOLVED' } }),
      this.conflictModel.count({ where }),
    ]);

    return { open, resolved, ignored, autoResolved, total };
  }
}
