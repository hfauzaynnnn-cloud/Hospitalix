import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class LostFoundService {
  private readonly logger = new Logger(LostFoundService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private get model() { return (this.prisma as any).lostFoundItem; }

  // ── Create ─────────────────────────────────────────────────

  async createItem(params: {
    dto: any;
    propertyId: string;
    actorUserId: string;
    linkedTaskId?: string;
  }) {
    const item = await this.model.create({
      data: {
        propertyId: params.propertyId,
        roomId: params.dto.roomId ?? null,
        reservationId: params.dto.reservationId ?? null,
        description: params.dto.description,
        dateFound: new Date(params.dto.dateFound),
        foundByUserId: params.actorUserId,
        storageLocation: params.dto.storageLocation ?? null,
        linkedTaskId: params.linkedTaskId ?? null,
        status: 'found',
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'LOST_FOUND_ITEM_CREATED',
      entityType: 'lost_found_item',
      entityId: item.id,
      afterState: {
        description: item.description,
        roomId: item.roomId,
        dateFound: item.dateFound,
      },
    });

    return item;
  }

  // ── Update ─────────────────────────────────────────────────

  async updateItem(params: {
    itemId: string;
    dto: any;
    propertyId: string;
    actorUserId: string;
  }) {
    const item = await this.findItem(params.itemId, params.propertyId);

    if (item.status === 'claimed' || item.status === 'disposed') {
      throw new BadRequestException({
        code: 'LF_010',
        message: `Cannot update a ${item.status} item`,
      });
    }

    const data: any = {};
    if (params.dto.description !== undefined) data.description = params.dto.description;
    if (params.dto.storageLocation !== undefined) data.storageLocation = params.dto.storageLocation;
    if (params.dto.status !== undefined) data.status = params.dto.status;

    const updated = await this.model.update({
      where: { id: item.id },
      data,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'LOST_FOUND_ITEM_UPDATED',
      entityType: 'lost_found_item',
      entityId: item.id,
      beforeState: item as any,
      afterState: updated as any,
    });

    return updated;
  }

  // ── Claim ──────────────────────────────────────────────────

  async claimItem(params: {
    itemId: string;
    propertyId: string;
    actorUserId: string;
    claimedByName: string;
    claimNotes?: string;
  }) {
    const item = await this.findItem(params.itemId, params.propertyId);

    if (item.status === 'claimed') {
      throw new BadRequestException({ code: 'LF_011', message: 'Item is already claimed' });
    }
    if (item.status === 'disposed') {
      throw new BadRequestException({ code: 'LF_012', message: 'Item has been disposed' });
    }

    const updated = await this.model.update({
      where: { id: item.id },
      data: {
        status: 'claimed',
        claimedAt: new Date(),
        claimedByName: params.claimedByName,
        claimNotes: params.claimNotes ?? null,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'LOST_FOUND_ITEM_CLAIMED',
      entityType: 'lost_found_item',
      entityId: item.id,
      beforeState: { status: item.status },
      afterState: { status: 'claimed', claimedByName: params.claimedByName },
    });

    return updated;
  }

  // ── List ───────────────────────────────────────────────────

  async listItems(params: {
    propertyId: string;
    roomId?: string;
    status?: string;
  }) {
    const where: any = { propertyId: params.propertyId };
    if (params.roomId) where.roomId = params.roomId;
    if (params.status) where.status = params.status;

    return this.model.findMany({
      where,
      orderBy: { dateFound: 'desc' },
    });
  }

  // ── Get ────────────────────────────────────────────────────

  async getItem(itemId: string, propertyId: string) {
    return this.findItem(itemId, propertyId);
  }

  // ── Private ────────────────────────────────────────────────

  private async findItem(itemId: string, propertyId: string) {
    const item = await this.model.findFirst({
      where: { id: itemId, propertyId },
    });
    if (!item) throw new NotFoundException({ code: 'LF_001', message: 'Lost & found item not found' });
    return item;
  }
}
