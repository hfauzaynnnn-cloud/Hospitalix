import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RoomReadinessService } from './room-readiness.service';
import { HousekeepingService } from './housekeeping.service';

const VALID_TICKET_TRANSITIONS: Record<string, string[]> = {
  reported: ['acknowledged', 'in_progress', 'cancelled'],
  acknowledged: ['in_progress', 'cancelled'],
  in_progress: ['waiting_parts', 'resolved', 'cancelled'],
  waiting_parts: ['in_progress', 'resolved', 'cancelled'],
  resolved: ['verified', 'closed', 'in_progress'],
  verified: ['closed'],
  closed: [],
  cancelled: [],
};

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly roomReadiness: RoomReadinessService,
    private readonly housekeeping: HousekeepingService,
  ) {}

  private get ticketModel() { return (this.prisma as any).maintenanceTicket; }
  private get commentModel() { return (this.prisma as any).maintenanceTicketComment; }
  private get roomBlockModel() { return (this.prisma as any).roomBlock; }

  // ── Create ticket ──────────────────────────────────────────

  async createTicket(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    if (params.dto.roomId) {
      const room = await this.prisma.room.findFirst({
        where: { id: params.dto.roomId, propertyId: params.propertyId },
      });
      if (!room) throw new NotFoundException({ code: 'MT_001', message: 'Room not found for this property' });
    }

    const ticket = await this.ticketModel.create({
      data: {
        propertyId: params.propertyId,
        roomId: params.dto.roomId ?? null,
        areaDescription: params.dto.areaDescription ?? null,
        category: params.dto.category,
        severity: params.dto.severity ?? 'medium',
        issueDescription: params.dto.issueDescription,
        reportedByUserId: params.actorUserId,
        requiresRoomBlock: params.dto.requiresRoomBlock ?? false,
        estimatedDowntimeHrs: params.dto.estimatedDowntimeHrs
          ? parseFloat(params.dto.estimatedDowntimeHrs)
          : null,
      },
    });

    // Auto-create room block if required and configured
    if (params.dto.requiresRoomBlock && params.dto.roomId) {
      const strategy = await this.housekeeping.getStrategy(params.propertyId);
      if (strategy.maintenanceAutoBlockMode === 'auto') {
        await this.createMaintenanceRoomBlock(
          params.dto.roomId,
          params.propertyId,
          ticket.id,
          params.actorUserId,
        );
      }
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_CREATED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      afterState: {
        roomId: ticket.roomId,
        category: ticket.category,
        severity: ticket.severity,
        requiresRoomBlock: ticket.requiresRoomBlock,
      },
    });

    return ticket;
  }

  // ── Update ticket ──────────────────────────────────────────

  async updateTicket(params: {
    ticketId: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);

    if (['closed', 'cancelled'].includes(ticket.status)) {
      throw new BadRequestException({ code: 'MT_010', message: 'Cannot update a closed or cancelled ticket' });
    }

    const data: any = {};
    if (params.dto.severity !== undefined) data.severity = params.dto.severity;
    if (params.dto.assignedToUserId !== undefined) data.assignedToUserId = params.dto.assignedToUserId;
    if (params.dto.issueDescription !== undefined) data.issueDescription = params.dto.issueDescription;
    if (params.dto.requiresRoomBlock !== undefined) data.requiresRoomBlock = params.dto.requiresRoomBlock;
    if (params.dto.estimatedDowntimeHrs !== undefined) {
      data.estimatedDowntimeHrs = parseFloat(params.dto.estimatedDowntimeHrs);
    }

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_UPDATED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: ticket as any,
      afterState: updated as any,
    });

    return updated;
  }

  // ── Acknowledge ticket ─────────────────────────────────────

  async acknowledgeTicket(params: {
    ticketId: string;
    propertyId: string;
    actorUserId: string;
    notes?: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);
    this.validateTransition(ticket.status, 'acknowledged');

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data: {
        status: 'acknowledged',
        acknowledgedAt: new Date(),
        assignedToUserId: ticket.assignedToUserId ?? params.actorUserId,
      },
    });

    if (params.notes) {
      await this.addComment(ticket.id, params.actorUserId, params.notes);
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_ACKNOWLEDGED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: { status: ticket.status },
      afterState: { status: 'acknowledged' },
    });

    return updated;
  }

  // ── Start work ─────────────────────────────────────────────

  async startTicket(params: {
    ticketId: string;
    propertyId: string;
    actorUserId: string;
    notes?: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);
    this.validateTransition(ticket.status, 'in_progress');

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data: {
        status: 'in_progress',
        startedAt: ticket.startedAt ?? new Date(),
        assignedToUserId: ticket.assignedToUserId ?? params.actorUserId,
      },
    });

    // If room block is required but not yet created, create it
    if (ticket.requiresRoomBlock && !ticket.roomBlockId && ticket.roomId) {
      await this.createMaintenanceRoomBlock(
        ticket.roomId,
        params.propertyId,
        ticket.id,
        params.actorUserId,
      );
    }

    if (params.notes) {
      await this.addComment(ticket.id, params.actorUserId, params.notes);
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_STARTED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: { status: ticket.status },
      afterState: { status: 'in_progress' },
    });

    return updated;
  }

  // ── Resolve ticket ─────────────────────────────────────────

  async resolveTicket(params: {
    ticketId: string;
    propertyId: string;
    actorUserId: string;
    resolutionNotes: string;
    actualDowntimeHrs?: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);
    this.validateTransition(ticket.status, 'resolved');

    const data: any = {
      status: 'resolved',
      resolvedAt: new Date(),
      resolutionNotes: params.resolutionNotes,
    };
    if (params.actualDowntimeHrs) {
      data.actualDowntimeHrs = parseFloat(params.actualDowntimeHrs);
    }

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data,
    });

    // Release room block if one exists
    if (ticket.roomBlockId) {
      await this.releaseRoomBlock(ticket.roomBlockId, params.propertyId, params.actorUserId);
    }

    // Generate post-maintenance clean task if room is set
    if (ticket.roomId) {
      const followUpTask = await this.housekeeping.onMaintenanceCompleted({
        roomId: ticket.roomId,
        propertyId: params.propertyId,
        ticketId: ticket.id,
      });
      if (followUpTask) {
        await this.ticketModel.update({
          where: { id: ticket.id },
          data: { followUpTaskId: followUpTask.id },
        });
      }
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_RESOLVED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: { status: ticket.status },
      afterState: { status: 'resolved', resolutionNotes: params.resolutionNotes },
    });

    return updated;
  }

  // ── Verify ticket ──────────────────────────────────────────

  async verifyTicket(params: {
    ticketId: string;
    propertyId: string;
    actorUserId: string;
    notes?: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);
    const strategy = await this.housekeeping.getStrategy(params.propertyId);

    if (!strategy.maintenanceRequiresVerification) {
      throw new BadRequestException({
        code: 'MT_020',
        message: 'Verification is not required for this property; close the ticket directly',
      });
    }

    this.validateTransition(ticket.status, 'verified');

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data: {
        status: 'verified',
        verifiedAt: new Date(),
      },
    });

    if (params.notes) {
      await this.addComment(ticket.id, params.actorUserId, params.notes);
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_VERIFIED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: { status: ticket.status },
      afterState: { status: 'verified' },
    });

    return updated;
  }

  // ── Close ticket ───────────────────────────────────────────

  async closeTicket(params: {
    ticketId: string;
    propertyId: string;
    actorUserId: string;
    notes?: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);
    const strategy = await this.housekeeping.getStrategy(params.propertyId);

    // If verification is required, must be verified before closing
    if (strategy.maintenanceRequiresVerification && ticket.status === 'resolved') {
      throw new BadRequestException({
        code: 'MT_021',
        message: 'Ticket must be verified before closing (verification is required)',
      });
    }

    this.validateTransition(ticket.status, 'closed');

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data: {
        status: 'closed',
        closedAt: new Date(),
      },
    });

    // Release room block if still active
    if (ticket.roomBlockId) {
      await this.releaseRoomBlock(ticket.roomBlockId, params.propertyId, params.actorUserId);
    }

    if (params.notes) {
      await this.addComment(ticket.id, params.actorUserId, params.notes);
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_CLOSED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: { status: ticket.status },
      afterState: { status: 'closed' },
    });

    return updated;
  }

  // ── Cancel ticket ──────────────────────────────────────────

  async cancelTicket(params: {
    ticketId: string;
    propertyId: string;
    actorUserId: string;
    notes?: string;
  }) {
    const ticket = await this.findTicket(params.ticketId, params.propertyId);
    this.validateTransition(ticket.status, 'cancelled');

    const updated = await this.ticketModel.update({
      where: { id: ticket.id },
      data: { status: 'cancelled' },
    });

    // Release room block if exists
    if (ticket.roomBlockId) {
      await this.releaseRoomBlock(ticket.roomBlockId, params.propertyId, params.actorUserId);
    }

    if (params.notes) {
      await this.addComment(ticket.id, params.actorUserId, params.notes);
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'MAINTENANCE_TICKET_CANCELLED',
      entityType: 'maintenance_ticket',
      entityId: ticket.id,
      beforeState: { status: ticket.status },
      afterState: { status: 'cancelled' },
    });

    return updated;
  }

  // ── List tickets ───────────────────────────────────────────

  async listTickets(params: {
    propertyId: string;
    roomId?: string;
    status?: string;
    category?: string;
    severity?: string;
    assignedToUserId?: string;
  }) {
    const where: any = { propertyId: params.propertyId };
    if (params.roomId) where.roomId = params.roomId;
    if (params.status) where.status = params.status;
    if (params.category) where.category = params.category;
    if (params.severity) where.severity = params.severity;
    if (params.assignedToUserId) where.assignedToUserId = params.assignedToUserId;

    return this.ticketModel.findMany({
      where,
      include: { comments: { orderBy: { createdAt: 'asc' } } },
      orderBy: [{ severity: 'desc' }, { openedAt: 'asc' }],
    });
  }

  // ── Get ticket ─────────────────────────────────────────────

  async getTicket(ticketId: string, propertyId: string) {
    const ticket = await this.ticketModel.findFirst({
      where: { id: ticketId, propertyId },
      include: { comments: { orderBy: { createdAt: 'asc' } } },
    });
    if (!ticket) throw new NotFoundException({ code: 'MT_002', message: 'Maintenance ticket not found' });
    return ticket;
  }

  // ── Private helpers ────────────────────────────────────────

  private async findTicket(ticketId: string, propertyId: string) {
    const ticket = await this.ticketModel.findFirst({
      where: { id: ticketId, propertyId },
    });
    if (!ticket) throw new NotFoundException({ code: 'MT_002', message: 'Maintenance ticket not found' });
    return ticket;
  }

  private validateTransition(currentStatus: string, targetStatus: string) {
    const allowed = VALID_TICKET_TRANSITIONS[currentStatus];
    if (!allowed || !allowed.includes(targetStatus)) {
      throw new BadRequestException({
        code: 'MT_011',
        message: `Invalid maintenance ticket transition: ${currentStatus} → ${targetStatus}`,
      });
    }
  }

  private async addComment(ticketId: string, userId: string, content: string) {
    await this.commentModel?.create?.({
      data: { ticketId, userId, content },
    });
  }

  private async createMaintenanceRoomBlock(
    roomId: string,
    propertyId: string,
    ticketId: string,
    actorUserId: string,
  ) {
    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + 30); // Default 30-day block

    const block = await this.roomBlockModel?.create?.({
      data: {
        roomId,
        startDate: today,
        endDate,
        blockType: 'maintenance',
        reason: `Maintenance ticket ${ticketId}`,
        isActive: true,
        createdByUserId: actorUserId,
      },
    });

    if (block) {
      await this.ticketModel.update({
        where: { id: ticketId },
        data: { roomBlockId: block.id },
      });

      // Update room status
      await this.roomReadiness.updateRoomStatus({
        roomId,
        propertyId,
        newStatus: 'out_of_order',
        actorUserId,
        reason: `Maintenance ticket ${ticketId}`,
        isOverride: true,
      });
    }

    return block;
  }

  private async releaseRoomBlock(
    blockId: string,
    propertyId: string,
    actorUserId: string,
  ) {
    try {
      const block = await this.roomBlockModel?.findUnique?.({ where: { id: blockId } });
      if (block && block.isActive) {
        await this.roomBlockModel.update({
          where: { id: blockId },
          data: { isActive: false },
        });

        // Reset room status to dirty (needs post-maintenance clean)
        await this.roomReadiness.updateRoomStatus({
          roomId: block.roomId,
          propertyId,
          newStatus: 'dirty',
          actorUserId,
          reason: 'Maintenance block released',
          isOverride: true,
        });
      }
    } catch (err) {
      this.logger.warn(`Failed to release room block ${blockId}: ${err}`);
    }
  }
}
