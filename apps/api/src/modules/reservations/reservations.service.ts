import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { GuestsService } from '../guests/guests.service';
import { AvailabilityService } from '../availability/availability.service';
import { RatesService } from '../rates/rates.service';
import { RestrictionsService } from '../restrictions/restrictions.service';
import { AriDebounceService } from '../channels/jobs/ari-debounce.service';
import { HousekeepingService } from '../housekeeping/housekeeping.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AdvancedFolioService } from '../folios/advanced-folio.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly guests: GuestsService,
    private readonly availability: AvailabilityService,
    private readonly rates: RatesService,
    private readonly restrictions: RestrictionsService,
    @Optional() private readonly ariDebounce?: AriDebounceService,
    @Optional() private readonly housekeeping?: HousekeepingService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly advancedFolio?: AdvancedFolioService,
  ) {}

  /**
   * Schedules an availability ARI push for the reservation's stay nights.
   *
   * Night-date semantics: arrivalDate is inclusive, departureDate is the
   * checkout date (exclusive of an occupied night). We pass the range as
   * [arrivalDate, departureDate] — which matches the `gte arrival, lt departure`
   * query shape already used by AvailabilityService and RestrictionsService,
   * so the downstream ARI push covers exactly the occupied nights.
   *
   * No-show triggering is intentionally omitted here — Night Audit owns that flow.
   */
  private scheduleAvailabilityPush(propertyId: string, arrivalDate: Date, departureDate: Date): void {
    if (!this.ariDebounce) return;
    const startDate = arrivalDate.toISOString().substring(0, 10);
    const endDate = departureDate.toISOString().substring(0, 10);
    this.ariDebounce.scheduleAriPush(propertyId, 'availability_change', startDate, endDate);
  }

  private ensureValidDates(arrivalDate: Date, departureDate: Date) {
    if (departureDate <= arrivalDate) {
      throw new BadRequestException({
        code: 'RES_001',
        message: 'Departure date must be after arrival date',
      });
    }
  }

  async createReservation(params: {
    dto: CreateReservationDto;
    propertyId: string;
    actorUserId: string;
    ipAddress?: string | null;
  }) {
    const arrivalDate = new Date(params.dto.arrivalDate);
    const departureDate = new Date(params.dto.departureDate);
    this.ensureValidDates(arrivalDate, departureDate);

    const arrivalStr = params.dto.arrivalDate;
    const departureStr = params.dto.departureDate;

    // ── 1. Validate availability for each room line ──────────
    for (const room of params.dto.rooms) {
      const check = await this.availability.checkAvailability({
        propertyId: params.propertyId,
        roomTypeId: room.roomTypeId,
        startDate: arrivalStr,
        endDate: departureStr,
        roomsNeeded: 1,
      });
      if (!check.available) {
        throw new BadRequestException({
          code: 'RES_002',
          message: `No availability for room type ${room.roomTypeId} across the requested dates`,
        });
      }
    }

    // ── 2. Validate restrictions for each room line ──────────
    for (const room of params.dto.rooms) {
      const violations = await this.restrictions.validateBookingRestrictions({
        propertyId: params.propertyId,
        ratePlanId: room.ratePlanId,
        roomTypeId: room.roomTypeId,
        arrivalDate: arrivalStr,
        departureDate: departureStr,
      });
      if (violations.length > 0) {
        throw new BadRequestException({
          code: 'RES_003',
          message: 'Booking restrictions violated',
          violations,
        });
      }
    }

    // ── 3. Calculate daily rates for each room line ──────────
    const losNights = Math.round(
      (departureDate.getTime() - arrivalDate.getTime()) / (1000 * 60 * 60 * 24),
    );

    const roomRateData: Array<{
      roomTypeId: string;
      ratePlanId?: string;
      adults: number;
      children: number;
      dailyRates: Array<{ date: Date; amount: number; source: string }>;
      totalAmount: number;
    }> = [];

    for (const room of params.dto.rooms) {
      const dailyRates: Array<{ date: Date; amount: number; source: string }> = [];
      const cursor = new Date(arrivalDate);
      let totalAmount = 0;

      for (let i = 0; i < losNights; i++) {
        const nightDate = new Date(cursor);

        if (room.ratePlanId) {
          const rateResult = await this.rates.calculateRate({
            propertyId: params.propertyId,
            ratePlanId: room.ratePlanId,
            roomTypeId: room.roomTypeId,
            date: nightDate,
            adults: room.adults,
            children: room.children,
          });
          dailyRates.push({ date: nightDate, amount: rateResult.amount, source: rateResult.source });
          totalAmount += rateResult.amount;
        } else {
          // No rate plan — use room type base rate as fallback
          const roomType = await this.prisma.roomType.findUnique({
            where: { id: room.roomTypeId },
          });
          const baseAmount = roomType ? Number(roomType.baseRate) : 0;
          dailyRates.push({ date: nightDate, amount: baseAmount, source: 'room_type_base' });
          totalAmount += baseAmount;
        }

        cursor.setDate(cursor.getDate() + 1);
      }

      roomRateData.push({
        roomTypeId: room.roomTypeId,
        ratePlanId: room.ratePlanId,
        adults: room.adults,
        children: room.children,
        dailyRates,
        totalAmount: Math.round(totalAmount * 100) / 100,
      });
    }

    // ── 4. Create guest profile ──────────────────────────────
    const guestProfile =
      await this.guests.findOrCreateGuestForProperty({
        propertyId: params.propertyId,
        firstName: params.dto.guest.firstName,
        lastName: params.dto.guest.lastName,
        email: params.dto.guest.email,
        phone: params.dto.guest.phone,
        actorUserId: params.actorUserId,
        ipAddress: params.ipAddress ?? undefined,
      });

    const confirmationNumber = `R-${Date.now()}-${Math.floor(
      Math.random() * 1000,
    ).toString(16)}`;

    // ── 5. Transactional reservation + rooms + daily rates ───
    const created = await this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.create({
        data: {
          propertyId: params.propertyId,
          guestProfileId: guestProfile.id,
          confirmationNumber,
          status: 'confirmed',
          arrivalDate,
          departureDate,
          bookedAt: new Date(),
          source: params.dto.source,
          externalReference: params.dto.externalReference,
        },
      });

      for (const roomData of roomRateData) {
        const roomLine = await tx.reservationRoom.create({
          data: {
            reservationId: reservation.id,
            roomTypeId: roomData.roomTypeId,
            adults: roomData.adults,
            children: roomData.children,
            totalAmount: roomData.totalAmount,
            currency: 'USD',
          },
        });

        for (const dr of roomData.dailyRates) {
          await tx.reservationDailyRate.create({
            data: {
              reservationRoomId: roomLine.id,
              date: dr.date,
              rateAmount: dr.amount,
              ratePlanId: roomData.ratePlanId ?? null,
            },
          });
        }
      }

      await tx.reservationGuest.create({
        data: {
          reservationId: reservation.id,
          guestProfileId: guestProfile.id,
          role: 'primary',
        },
      });

      await tx.reservationStatusHistory.create({
        data: {
          reservationId: reservation.id,
          fromStatus: null,
          toStatus: 'confirmed',
          changedAt: new Date(),
          changedByUserId: params.actorUserId,
          reason: 'created',
        },
      });

      await tx.stayRecord.create({
        data: {
          reservationId: reservation.id,
          status: 'planned',
        },
      });

      return reservation;
    });

    // ── 6. Audit log ─────────────────────────────────────────
    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RESERVATION_CREATED',
      entityType: 'reservation',
      entityId: created.id,
      beforeState: null,
      afterState: {
        status: created.status,
        arrivalDate,
        departureDate,
        roomRateData: roomRateData.map((r) => ({
          roomTypeId: r.roomTypeId,
          ratePlanId: r.ratePlanId,
          totalAmount: r.totalAmount,
          nights: r.dailyRates.length,
        })),
      },
      ipAddress: params.ipAddress ?? null,
    });

    // Reservation consumes inventory — push ARI for the stay window.
    this.scheduleAvailabilityPush(params.propertyId, arrivalDate, departureDate);

    // Queue booking confirmation notification.
    if (this.notificationsService) {
      try {
        await this.notificationsService.onReservationCreated({
          propertyId: params.propertyId,
          reservationId: created.id,
          confirmationNumber,
          guestName: `${params.dto.guest.firstName} ${params.dto.guest.lastName}`,
          guestEmail: params.dto.guest.email,
          guestPhone: params.dto.guest.phone,
          arrivalDate: params.dto.arrivalDate,
          departureDate: params.dto.departureDate,
          roomType: roomRateData[0]?.roomTypeId,
          totalAmount: roomRateData.reduce((s, r) => s + r.totalAmount, 0),
        });
      } catch { /* never block reservation creation */ }
    }

    return created;
  }

  async findByIdForProperty(id: string, propertyId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id, propertyId },
      include: {
        rooms: { include: { dailyRates: true } },
        guests: true,
        guestProfile: true,
        statusHistory: true,
        notes: true,
        specialRequests: true,
        stayRecord: true,
      },
    });
    if (!reservation) {
      throw new NotFoundException({
        code: 'RES_404',
        message: 'Reservation not found',
      });
    }
    return reservation;
  }

  async searchReservations(params: {
    propertyId: string;
    status?: string;
    arrivalDate?: string;
  }) {
    const where: Record<string, unknown> = {
      propertyId: params.propertyId,
    };
    if (params.status) {
      where['status'] = params.status;
    }
    if (params.arrivalDate) {
      where['arrivalDate'] = new Date(params.arrivalDate);
    }
    return this.prisma.reservation.findMany({
      where,
    });
  }

  async updateReservation(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
    dto: UpdateReservationDto;
  }) {
    const existing = await this.findByIdForProperty(
      params.id,
      params.propertyId,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedRes = await tx.reservation.update({
        where: { id: existing.id },
        data: {
          arrivalDate: params.dto.arrivalDate
            ? new Date(params.dto.arrivalDate)
            : existing.arrivalDate,
          departureDate: params.dto.departureDate
            ? new Date(params.dto.departureDate)
            : existing.departureDate,
        },
      });

      await tx.reservationStatusHistory.create({
        data: {
          reservationId: updatedRes.id,
          fromStatus: existing.status,
          toStatus: updatedRes.status,
          changedAt: new Date(),
          changedByUserId: params.actorUserId,
          reason: 'modified',
        },
      });

      return updatedRes;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RESERVATION_MODIFIED',
      entityType: 'reservation',
      entityId: updated.id,
      beforeState: { arrivalDate: existing.arrivalDate, departureDate: existing.departureDate },
      afterState: {
        arrivalDate: updated.arrivalDate,
        departureDate: updated.departureDate,
      },
    });

    return updated;
  }

  async cancelReservation(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
    reason?: string;
  }) {
    const existing = await this.findByIdForProperty(
      params.id,
      params.propertyId,
    );

    if (existing.status === 'checked_in' || existing.status === 'checked_out') {
      throw new BadRequestException({
        code: 'RES_012',
        message: 'Cannot cancel checked-in or checked-out stay',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.reservation.update({
        where: { id: existing.id },
        data: { status: 'cancelled' },
      });

      await tx.reservationStatusHistory.create({
        data: {
          reservationId: res.id,
          fromStatus: existing.status,
          toStatus: 'cancelled',
          changedAt: new Date(),
          changedByUserId: params.actorUserId,
          reason: params.reason ?? 'cancelled',
        },
      });

      return res;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'RESERVATION_CANCELLED',
      entityType: 'reservation',
      entityId: updated.id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
    });

    // Cancellation releases inventory — push ARI so OTAs see availability restored.
    this.scheduleAvailabilityPush(params.propertyId, existing.arrivalDate, existing.departureDate);

    // Queue cancellation notification.
    if (this.notificationsService && existing.guestProfile) {
      try {
        await this.notificationsService.onReservationCancelled({
          propertyId: params.propertyId,
          reservationId: updated.id,
          confirmationNumber: existing.confirmationNumber,
          guestName: `${existing.guestProfile.firstName} ${existing.guestProfile.lastName}`,
          guestEmail: existing.guestProfile.email ?? undefined,
          arrivalDate: existing.arrivalDate.toISOString().substring(0, 10),
          departureDate: existing.departureDate.toISOString().substring(0, 10),
        });
      } catch { /* never block cancellation */ }
    }

    return updated;
  }

  async checkIn(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const reservation = await this.findByIdForProperty(
      params.id,
      params.propertyId,
    );
    if (reservation.status !== 'confirmed') {
      throw new BadRequestException({
        code: 'RES_020',
        message: 'Only confirmed reservations can be checked in',
      });
    }

    const today = new Date();
    const businessDate = today.toISOString().substring(0, 10);
    const arrival = reservation.arrivalDate.toISOString().substring(0, 10);
    if (businessDate !== arrival) {
      throw new BadRequestException({
        code: 'RES_021',
        message: 'Check-in only allowed on arrival date',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: 'checked_in' },
      });

      await tx.reservationStatusHistory.create({
        data: {
          reservationId: res.id,
          fromStatus: reservation.status,
          toStatus: 'checked_in',
          changedAt: new Date(),
          changedByUserId: params.actorUserId,
          reason: 'check_in',
        },
      });

      await tx.stayRecord.update({
        where: { reservationId: res.id },
        data: {
          status: 'in_house',
          checkedInAt: new Date(),
        },
      });

      return res;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'STAY_CHECKED_IN',
      entityType: 'reservation',
      entityId: updated.id,
      beforeState: { status: reservation.status },
      afterState: { status: updated.status },
    });

    // Room transitions to in-house — push ARI so OTAs stop offering those dates.
    this.scheduleAvailabilityPush(params.propertyId, reservation.arrivalDate, reservation.departureDate);

    // Queue check-in welcome notification.
    if (this.notificationsService && reservation.guestProfile) {
      try {
        await this.notificationsService.onCheckIn({
          propertyId: params.propertyId,
          reservationId: updated.id,
          confirmationNumber: reservation.confirmationNumber,
          guestName: `${reservation.guestProfile.firstName} ${reservation.guestProfile.lastName}`,
          guestEmail: reservation.guestProfile.email ?? undefined,
          departureDate: reservation.departureDate.toISOString().substring(0, 10),
        });
      } catch { /* never block check-in */ }
    }

    return updated;
  }

  async checkOut(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const reservation = await this.findByIdForProperty(
      params.id,
      params.propertyId,
    );
    if (reservation.status !== 'checked_in') {
      throw new BadRequestException({
        code: 'RES_022',
        message: 'Only checked-in reservations can be checked out',
      });
    }

    // Zero-balance checkout enforcement
    if (this.advancedFolio) {
      const settlement = await this.advancedFolio.checkReservationSettlement({
        reservationId: reservation.id,
        propertyId: params.propertyId,
      });
      if (!settlement.canCheckOut) {
        throw new BadRequestException({
          code: 'RES_030',
          message: 'Cannot check out: unsettled folio balance(s) remain',
          unsettledFolios: settlement.unsettledFolios,
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: 'checked_out' },
      });

      await tx.reservationStatusHistory.create({
        data: {
          reservationId: res.id,
          fromStatus: reservation.status,
          toStatus: 'checked_out',
          changedAt: new Date(),
          changedByUserId: params.actorUserId,
          reason: 'check_out',
        },
      });

      await tx.stayRecord.update({
        where: { reservationId: res.id },
        data: {
          status: 'checked_out',
          checkedOutAt: new Date(),
        },
      });

      return res;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'STAY_CHECKED_OUT',
      entityType: 'reservation',
      entityId: updated.id,
      beforeState: { status: reservation.status },
      afterState: { status: updated.status },
    });

    // Room is now vacant — push ARI so OTAs see the room available again.
    this.scheduleAvailabilityPush(params.propertyId, reservation.arrivalDate, reservation.departureDate);

    // Mark assigned rooms dirty and auto-create checkout cleaning tasks.
    if (this.housekeeping) {
      try {
        await this.housekeeping.markRoomsDirtyForReservation({
          reservationId: reservation.id,
          propertyId: params.propertyId,
        });
      } catch (err) {
        // Never let housekeeping failures block checkout
      }
    }

    // Queue check-out receipt notification.
    if (this.notificationsService && reservation.guestProfile) {
      try {
        await this.notificationsService.onCheckOut({
          propertyId: params.propertyId,
          reservationId: updated.id,
          confirmationNumber: reservation.confirmationNumber,
          guestName: `${reservation.guestProfile.firstName} ${reservation.guestProfile.lastName}`,
          guestEmail: reservation.guestProfile.email ?? undefined,
          arrivalDate: reservation.arrivalDate.toISOString().substring(0, 10),
          departureDate: reservation.departureDate.toISOString().substring(0, 10),
        });
      } catch { /* never block checkout */ }
    }

    return updated;
  }
}

