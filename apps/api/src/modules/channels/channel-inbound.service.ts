import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ChannelsService } from './channels.service';
import { BookingImportService } from './booking-import.service';
import { CanonicalReservation } from './interfaces/channel-adapter.interface';

export interface InboundResult {
  status: 'imported' | 'modified' | 'cancelled' | 'duplicate' | 'conflict' | 'missing_mapping' | 'error';
  reservationId?: string;
  conflictId?: string;
  error?: string;
}

/**
 * ChannelInboundService — Handles inbound reservation events from OTAs
 * including new bookings, modifications, and cancellations.
 *
 * Provides idempotency via ChannelReservationLink and ChannelEvent,
 * detects conflicts (e.g., modification after checkout), and records
 * ChannelConflict entities for manual review when needed.
 */
@Injectable()
export class ChannelInboundService {
  private readonly logger = new Logger(ChannelInboundService.name);

  private get channelReservationLink() {
    return (this.prisma as any).channelReservationLink;
  }

  private get channelConflict() {
    return (this.prisma as any).channelConflict;
  }

  private get channelEvent() {
    return (this.prisma as any).channelEvent;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly channels: ChannelsService,
    private readonly bookingImport: BookingImportService,
  ) {}

  // ── Process inbound reservation event ──────────────────────

  async processInboundReservation(params: {
    propertyId: string;
    channelCode: string;
    rawPayload: unknown;
    canonical: CanonicalReservation;
    eventType: 'new' | 'modification' | 'cancellation';
    actorUserId: string;
    ipAddress?: string | null;
  }): Promise<InboundResult> {
    const { propertyId, channelCode, canonical, eventType } = params;

    // Find channel connection
    const channel = await this.channels.findChannelByPropertyAndCode(propertyId, channelCode);
    if (!channel) {
      return { status: 'missing_mapping', error: 'Channel not found for property' };
    }

    // Idempotency check via ChannelEvent
    const idempotencyKey = `${channelCode}:${canonical.externalBookingId}:${eventType}`;
    const existingEvent = await this.channelEvent.findUnique({
      where: {
        uq_channel_event_idempotency: {
          channelId: channel.id,
          idempotencyKey,
        },
      },
    });

    if (existingEvent && existingEvent.status === 'completed') {
      this.logger.log(`Duplicate event ignored: ${idempotencyKey}`);
      return { status: 'duplicate', reservationId: existingEvent.externalRef ?? undefined };
    }

    // Record the event
    const event = existingEvent ?? await this.channelEvent.create({
      data: {
        channelId: channel.id,
        propertyId,
        eventType: this.mapEventType(eventType),
        direction: 'PULL',
        idempotencyKey,
        externalRef: canonical.externalBookingId,
        requestPayload: params.rawPayload as any,
        status: 'processing',
      },
    });

    try {
      let result: InboundResult;

      switch (eventType) {
        case 'new':
          result = await this.handleNewReservation(channel, params, event.id);
          break;
        case 'modification':
          result = await this.handleModification(channel, params, event.id);
          break;
        case 'cancellation':
          result = await this.handleCancellation(channel, params, event.id);
          break;
        default:
          result = { status: 'error', error: `Unknown event type: ${eventType}` };
      }

      // Update event status
      await this.channelEvent.update({
        where: { id: event.id },
        data: {
          status: result.status === 'conflict' ? 'conflict' : (result.status === 'error' || result.status === 'missing_mapping') ? 'failed' : 'completed',
          processedAt: new Date(),
          errorMessage: result.error ?? null,
        },
      });

      return result;
    } catch (err: any) {
      await this.channelEvent.update({
        where: { id: event.id },
        data: {
          status: 'failed',
          errorMessage: err.message,
        },
      });
      throw err;
    }
  }

  // ── New reservation ────────────────────────────────────────

  private async handleNewReservation(
    channel: any,
    params: {
      propertyId: string;
      channelCode: string;
      rawPayload: unknown;
      canonical: CanonicalReservation;
      actorUserId: string;
      ipAddress?: string | null;
    },
    eventId: string,
  ): Promise<InboundResult> {
    // Check if reservation link already exists
    const existingLink = await this.channelReservationLink.findUnique({
      where: {
        uq_channel_ext_reservation: {
          channelId: channel.id,
          externalReservationId: params.canonical.externalBookingId,
        },
      },
    });

    if (existingLink) {
      return { status: 'duplicate', reservationId: existingLink.reservationId };
    }

    // Delegate to existing BookingImportService
    const importResult = await this.bookingImport.importBooking({
      propertyId: params.propertyId,
      channelCode: params.channelCode,
      rawPayload: params.rawPayload,
      canonical: params.canonical,
      actorUserId: params.actorUserId,
      ipAddress: params.ipAddress,
    });

    if (importResult.status === 'imported' && importResult.reservationId) {
      // Create reservation link
      await this.channelReservationLink.create({
        data: {
          channelId: channel.id,
          reservationId: importResult.reservationId,
          externalReservationId: params.canonical.externalBookingId,
          channelCode: params.channelCode,
          externalStatus: 'new',
          lastExternalPayload: params.rawPayload as any,
          lastSyncedAt: new Date(),
        },
      });

      return { status: 'imported', reservationId: importResult.reservationId };
    }

    return {
      status: importResult.status as InboundResult['status'],
      reservationId: importResult.reservationId,
      error: importResult.error,
    };
  }

  // ── Modification ───────────────────────────────────────────

  private async handleModification(
    channel: any,
    params: {
      propertyId: string;
      channelCode: string;
      rawPayload: unknown;
      canonical: CanonicalReservation;
      actorUserId: string;
      ipAddress?: string | null;
    },
    eventId: string,
  ): Promise<InboundResult> {
    const link = await this.channelReservationLink.findUnique({
      where: {
        uq_channel_ext_reservation: {
          channelId: channel.id,
          externalReservationId: params.canonical.externalBookingId,
        },
      },
    });

    if (!link) {
      // No existing reservation found — treat as new
      this.logger.warn(
        `Modification received for unknown reservation ${params.canonical.externalBookingId}, treating as new`,
      );
      return this.handleNewReservation(channel, params, eventId);
    }

    // Check if reservation is in a modifiable state
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: link.reservationId },
    });

    if (!reservation) {
      return this.createConflict(channel, params, 'MODIFICATION_CONFLICT', {
        message: 'Internal reservation not found for linked external ID',
        externalBookingId: params.canonical.externalBookingId,
        reservationId: link.reservationId,
      });
    }

    const nonModifiableStatuses = ['checked_out', 'cancelled', 'no_show'];
    if (nonModifiableStatuses.includes(reservation.status)) {
      return this.createConflict(channel, params, 'MODIFICATION_CONFLICT', {
        message: `Cannot modify reservation in status '${reservation.status}'`,
        reservationId: reservation.id,
        currentStatus: reservation.status,
      });
    }

    // Apply modification: update dates and rooms
    try {
      await this.prisma.reservation.update({
        where: { id: reservation.id },
        data: {
          arrivalDate: new Date(params.canonical.arrivalDate),
          departureDate: new Date(params.canonical.departureDate),
        },
      });

      // Update reservation link
      await this.channelReservationLink.update({
        where: { id: link.id },
        data: {
          externalStatus: 'modified',
          lastExternalPayload: params.rawPayload as any,
          lastSyncedAt: new Date(),
        },
      });

      await this.audit.recordEvent({
        actorId: params.actorUserId,
        propertyId: params.propertyId,
        action: 'CHANNEL_RESERVATION_MODIFIED',
        entityType: 'reservation',
        entityId: reservation.id,
        beforeState: {
          arrivalDate: reservation.arrivalDate,
          departureDate: reservation.departureDate,
        },
        afterState: {
          arrivalDate: params.canonical.arrivalDate,
          departureDate: params.canonical.departureDate,
          channelCode: params.channelCode,
          externalBookingId: params.canonical.externalBookingId,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return { status: 'modified', reservationId: reservation.id };
    } catch (err: any) {
      return this.createConflict(channel, params, 'MODIFICATION_CONFLICT', {
        message: `Modification failed: ${err.message}`,
        reservationId: reservation.id,
      });
    }
  }

  // ── Cancellation ───────────────────────────────────────────

  private async handleCancellation(
    channel: any,
    params: {
      propertyId: string;
      channelCode: string;
      rawPayload: unknown;
      canonical: CanonicalReservation;
      actorUserId: string;
      ipAddress?: string | null;
    },
    eventId: string,
  ): Promise<InboundResult> {
    const link = await this.channelReservationLink.findUnique({
      where: {
        uq_channel_ext_reservation: {
          channelId: channel.id,
          externalReservationId: params.canonical.externalBookingId,
        },
      },
    });

    if (!link) {
      return this.createConflict(channel, params, 'STALE_UPDATE', {
        message: 'Cancellation received for unknown reservation',
        externalBookingId: params.canonical.externalBookingId,
      });
    }

    const reservation = await this.prisma.reservation.findUnique({
      where: { id: link.reservationId },
    });

    if (!reservation) {
      return this.createConflict(channel, params, 'STALE_UPDATE', {
        message: 'Internal reservation not found',
        reservationId: link.reservationId,
      });
    }

    // Check if cancellation makes sense
    if (reservation.status === 'checked_out') {
      return this.createConflict(channel, params, 'CANCELLATION_AFTER_CHECKOUT', {
        message: 'Cancellation received after checkout',
        reservationId: reservation.id,
        currentStatus: reservation.status,
      });
    }

    if (reservation.status === 'cancelled') {
      // Already cancelled — idempotent
      return { status: 'duplicate', reservationId: reservation.id };
    }

    try {
      const previousStatus = reservation.status;

      await this.prisma.reservation.update({
        where: { id: reservation.id },
        data: { status: 'cancelled' as any },
      });

      // Record status history
      await this.prisma.reservationStatusHistory.create({
        data: {
          reservationId: reservation.id,
          fromStatus: previousStatus,
          toStatus: 'cancelled' as any,
          changedAt: new Date(),
          reason: `Cancelled by OTA ${params.channelCode} (ext: ${params.canonical.externalBookingId})`,
        },
      });

      // Update link
      await this.channelReservationLink.update({
        where: { id: link.id },
        data: {
          externalStatus: 'cancelled',
          lastExternalPayload: params.rawPayload as any,
          lastSyncedAt: new Date(),
        },
      });

      await this.audit.recordEvent({
        actorId: params.actorUserId,
        propertyId: params.propertyId,
        action: 'CHANNEL_RESERVATION_CANCELLED',
        entityType: 'reservation',
        entityId: reservation.id,
        beforeState: { status: previousStatus },
        afterState: {
          status: 'cancelled',
          channelCode: params.channelCode,
          externalBookingId: params.canonical.externalBookingId,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return { status: 'cancelled', reservationId: reservation.id };
    } catch (err: any) {
      return this.createConflict(channel, params, 'STALE_UPDATE', {
        message: `Cancellation failed: ${err.message}`,
        reservationId: reservation.id,
      });
    }
  }

  // ── Conflict creation ──────────────────────────────────────

  private async createConflict(
    channel: any,
    params: {
      propertyId: string;
      canonical: CanonicalReservation;
    },
    conflictType: string,
    details: Record<string, unknown>,
  ): Promise<InboundResult> {
    const conflict = await this.channelConflict.create({
      data: {
        channelId: channel.id,
        propertyId: params.propertyId,
        conflictType: conflictType as any,
        status: 'OPEN',
        entityType: 'reservation',
        entityId: (details.reservationId as string) ?? null,
        externalRef: params.canonical.externalBookingId,
        description: (details.message as string) ?? 'Unknown conflict',
        details: details as any,
      },
    });

    this.logger.warn(
      `Conflict created: ${conflictType} for ${params.canonical.externalBookingId} (conflict=${conflict.id})`,
    );

    return {
      status: 'conflict',
      conflictId: conflict.id,
      reservationId: (details.reservationId as string) ?? undefined,
      error: details.message as string,
    };
  }

  // ── Helpers ────────────────────────────────────────────────

  private mapEventType(eventType: string): string {
    switch (eventType) {
      case 'new': return 'RESERVATION_NEW';
      case 'modification': return 'RESERVATION_MODIFY';
      case 'cancellation': return 'RESERVATION_CANCEL';
      default: return 'WEBHOOK_RECEIVED';
    }
  }
}
