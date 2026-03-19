import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ReservationsService } from '../reservations/reservations.service';
import { ChannelsService } from './channels.service';
import { CanonicalReservation } from './interfaces/channel-adapter.interface';

@Injectable()
export class BookingImportService {
  private readonly logger = new Logger(BookingImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reservations: ReservationsService,
    private readonly channels: ChannelsService,
  ) {}

  /**
   * Import a booking from an OTA webhook or poll.
   * Follows the spec:
   *  1. Persist raw payload
   *  2. Idempotency check
   *  3. Map external IDs to internal IDs
   *  4. Create reservation via existing ReservationsService
   *  5. Mark payload as imported
   */
  async importBooking(params: {
    propertyId: string;
    channelCode: string;
    rawPayload: unknown;
    canonical: CanonicalReservation;
    actorUserId: string;
    ipAddress?: string | null;
  }): Promise<{ status: 'imported' | 'duplicate' | 'missing_mapping'; reservationId?: string; error?: string }> {
    const { propertyId, channelCode, rawPayload, canonical } = params;

    // ── 1. Find channel ────────────────────────────────────
    const channel = await this.channels.findChannelByPropertyAndCode(propertyId, channelCode);
    const channelId = channel?.id ?? null;

    // ── 2. Persist raw payload ─────────────────────────────
    // Check if this external booking already exists (idempotency)
    const existingPayload = await this.prisma.channelRawPayload.findUnique({
      where: {
        uq_raw_payload_ext_booking: {
          channelCode,
          externalBookingId: canonical.externalBookingId,
        },
      },
    });

    if (existingPayload) {
      if (existingPayload.status === 'IMPORTED' || existingPayload.status === 'DUPLICATE') {
        this.logger.log(
          `Duplicate booking ignored: ${channelCode}:${canonical.externalBookingId}`,
        );
        return {
          status: 'duplicate',
          reservationId: existingPayload.reservationId ?? undefined,
        };
      }
      // If previously failed, allow retry by updating
      await this.prisma.channelRawPayload.update({
        where: { id: existingPayload.id },
        data: { status: 'PROCESSING', rawPayload: rawPayload as any },
      });
    }

    const payloadRecord = existingPayload ?? await this.prisma.channelRawPayload.create({
      data: {
        propertyId,
        channelId,
        channelCode,
        externalBookingId: canonical.externalBookingId,
        rawPayload: rawPayload as any,
        status: 'PROCESSING',
      },
    });

    // ── 3. Map external IDs to internal ────────────────────
    if (!channelId) {
      await this.prisma.channelRawPayload.update({
        where: { id: payloadRecord.id },
        data: { status: 'MISSING_MAPPING', errorMessage: 'Channel not found for property' },
      });
      return { status: 'missing_mapping', error: 'Channel not found for property' };
    }

    const mappedRooms: Array<{
      roomTypeId: string;
      ratePlanId?: string;
      adults: number;
      children: number;
    }> = [];

    for (const room of canonical.rooms) {
      const roomTypeId = await this.channels.resolveInternalRoomTypeId(channelId, room.externalRoomId);
      if (!roomTypeId) {
        await this.prisma.channelRawPayload.update({
          where: { id: payloadRecord.id },
          data: {
            status: 'MISSING_MAPPING',
            errorMessage: `Unmapped external room ID: ${room.externalRoomId}`,
          },
        });
        return {
          status: 'missing_mapping',
          error: `Unmapped external room ID: ${room.externalRoomId}`,
        };
      }

      let ratePlanId: string | undefined;
      if (room.externalRatePlanId) {
        const resolved = await this.channels.resolveInternalRatePlanId(channelId, room.externalRatePlanId);
        ratePlanId = resolved ?? undefined;
        // Not having a rate plan mapping is a soft warning, not a blocker
      }

      mappedRooms.push({
        roomTypeId,
        ratePlanId,
        adults: room.adults,
        children: room.children,
      });
    }

    // ── 4. Create reservation via existing flow ────────────
    try {
      const reservation = await this.reservations.createReservation({
        dto: {
          guest: {
            firstName: canonical.guest.firstName,
            lastName: canonical.guest.lastName,
            email: canonical.guest.email,
            phone: canonical.guest.phone,
          },
          rooms: mappedRooms,
          arrivalDate: canonical.arrivalDate,
          departureDate: canonical.departureDate,
          source: 'ota' as any,
          externalReference: `${channelCode}:${canonical.externalBookingId}`,
        },
        propertyId,
        actorUserId: params.actorUserId,
        ipAddress: params.ipAddress,
      });

      // ── 5. Mark payload as imported ────────────────────
      await this.prisma.channelRawPayload.update({
        where: { id: payloadRecord.id },
        data: {
          status: 'IMPORTED',
          reservationId: reservation.id,
          processedAt: new Date(),
        },
      });

      await this.audit.recordEvent({
        actorId: params.actorUserId,
        propertyId,
        action: 'CHANNEL_BOOKING_IMPORTED',
        entityType: 'reservation',
        entityId: reservation.id,
        beforeState: null,
        afterState: {
          channelCode,
          externalBookingId: canonical.externalBookingId,
          reservationId: reservation.id,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return { status: 'imported', reservationId: reservation.id };
    } catch (err: any) {
      await this.prisma.channelRawPayload.update({
        where: { id: payloadRecord.id },
        data: {
          status: 'FAILED',
          errorMessage: err.message ?? 'Unknown error during reservation creation',
        },
      });

      throw err;
    }
  }
}
