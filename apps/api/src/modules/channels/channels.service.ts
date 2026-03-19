import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateChannelDto } from './dto/create-channel.dto';
import {
  CreateChannelRoomMappingDto,
  CreateChannelRatePlanMappingDto,
} from './dto/create-channel-mapping.dto';

@Injectable()
export class ChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Channel CRUD ──────────────────────────────────────────

  async createChannel(params: {
    dto: CreateChannelDto;
    propertyId: string;
    actorUserId: string;
    ipAddress?: string | null;
  }) {
    const existing = await this.prisma.channel.findUnique({
      where: {
        uq_channel_property_code: {
          propertyId: params.propertyId,
          channelCode: params.dto.channelCode,
        },
      },
    });
    if (existing) {
      throw new ConflictException({
        code: 'CH_001',
        message: `Channel ${params.dto.channelCode} already connected to this property`,
      });
    }

    const channel = await this.prisma.channel.create({
      data: {
        propertyId: params.propertyId,
        channelCode: params.dto.channelCode,
        name: params.dto.name,
        credentialsEncrypted: params.dto.credentialsEncrypted ?? null,
        externalPropertyId: params.dto.externalPropertyId ?? null,
        webhookSecret: params.dto.webhookSecret ?? null,
        status: 'INACTIVE',
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_CREATED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: null,
      afterState: {
        channelCode: channel.channelCode,
        name: channel.name,
        status: channel.status,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return channel;
  }

  async activateChannel(params: {
    channelId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.channelId, params.propertyId);
    const updated = await this.prisma.channel.update({
      where: { id: channel.id },
      data: { status: 'ACTIVE' },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ACTIVATED',
      entityType: 'channel',
      entityId: channel.id,
      beforeState: { status: channel.status },
      afterState: { status: 'ACTIVE' },
      ipAddress: null,
    });

    return updated;
  }

  async listChannels(propertyId: string) {
    return this.prisma.channel.findMany({
      where: { propertyId },
      include: {
        roomMappings: true,
        ratePlanMappings: true,
      },
    });
  }

  async getChannel(channelId: string, propertyId: string) {
    return this.findChannelOrThrow(channelId, propertyId);
  }

  // ── Room Mappings ─────────────────────────────────────────

  async createRoomMapping(params: {
    dto: CreateChannelRoomMappingDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.dto.channelId, params.propertyId);

    const roomType = await this.prisma.roomType.findUnique({
      where: { id: params.dto.roomTypeId },
    });
    if (!roomType || roomType.propertyId !== params.propertyId) {
      throw new BadRequestException({
        code: 'CH_010',
        message: 'Room type not found or belongs to a different property',
      });
    }

    const mapping = await this.prisma.channelRoomMapping.create({
      data: {
        channelId: channel.id,
        roomTypeId: params.dto.roomTypeId,
        externalRoomId: params.dto.externalRoomId,
        externalRoomName: params.dto.externalRoomName ?? null,
        pushAri: params.dto.pushAri ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_ROOM_MAPPED',
      entityType: 'channel_room_mapping',
      entityId: mapping.id,
      beforeState: null,
      afterState: {
        channelId: channel.id,
        roomTypeId: params.dto.roomTypeId,
        externalRoomId: params.dto.externalRoomId,
      },
      ipAddress: null,
    });

    return mapping;
  }

  async listRoomMappings(channelId: string, propertyId: string) {
    await this.findChannelOrThrow(channelId, propertyId);
    return this.prisma.channelRoomMapping.findMany({
      where: { channelId },
      include: { roomType: true },
    });
  }

  // ── Rate Plan Mappings ────────────────────────────────────

  async createRatePlanMapping(params: {
    dto: CreateChannelRatePlanMappingDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const channel = await this.findChannelOrThrow(params.dto.channelId, params.propertyId);

    const ratePlan = await this.prisma.ratePlan.findUnique({
      where: { id: params.dto.ratePlanId },
    });
    if (!ratePlan || ratePlan.propertyId !== params.propertyId) {
      throw new BadRequestException({
        code: 'CH_011',
        message: 'Rate plan not found or belongs to a different property',
      });
    }

    const mapping = await this.prisma.channelRatePlanMapping.create({
      data: {
        channelId: channel.id,
        ratePlanId: params.dto.ratePlanId,
        externalRatePlanId: params.dto.externalRatePlanId,
        externalRatePlanName: params.dto.externalRatePlanName ?? null,
        pushAri: params.dto.pushAri ?? true,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'CHANNEL_RATE_PLAN_MAPPED',
      entityType: 'channel_rate_plan_mapping',
      entityId: mapping.id,
      beforeState: null,
      afterState: {
        channelId: channel.id,
        ratePlanId: params.dto.ratePlanId,
        externalRatePlanId: params.dto.externalRatePlanId,
      },
      ipAddress: null,
    });

    return mapping;
  }

  async listRatePlanMappings(channelId: string, propertyId: string) {
    await this.findChannelOrThrow(channelId, propertyId);
    return this.prisma.channelRatePlanMapping.findMany({
      where: { channelId },
      include: { ratePlan: true },
    });
  }

  // ── Lookup helpers for other services ─────────────────────

  async findChannelByPropertyAndCode(propertyId: string, channelCode: string) {
    return this.prisma.channel.findUnique({
      where: {
        uq_channel_property_code: {
          propertyId,
          channelCode: channelCode as any,
        },
      },
    });
  }

  async getRoomMappingsByChannel(channelId: string) {
    return this.prisma.channelRoomMapping.findMany({
      where: { channelId, isActive: true },
    });
  }

  async getRatePlanMappingsByChannel(channelId: string) {
    return this.prisma.channelRatePlanMapping.findMany({
      where: { channelId, isActive: true },
    });
  }

  async resolveInternalRoomTypeId(channelId: string, externalRoomId: string): Promise<string | null> {
    const mapping = await this.prisma.channelRoomMapping.findUnique({
      where: {
        uq_channel_ext_room: {
          channelId,
          externalRoomId,
        },
      },
    });
    return mapping?.roomTypeId ?? null;
  }

  async resolveInternalRatePlanId(channelId: string, externalRatePlanId: string): Promise<string | null> {
    const mapping = await this.prisma.channelRatePlanMapping.findUnique({
      where: {
        uq_channel_ext_rate_plan: {
          channelId,
          externalRatePlanId,
        },
      },
    });
    return mapping?.ratePlanId ?? null;
  }

  // ── Internals ─────────────────────────────────────────────

  private async findChannelOrThrow(channelId: string, propertyId: string) {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, propertyId },
    });
    if (!channel) {
      throw new NotFoundException({
        code: 'CH_002',
        message: 'Channel not found for this property',
      });
    }
    return channel;
  }
}
