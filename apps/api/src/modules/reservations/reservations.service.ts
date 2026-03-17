import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { GuestsService } from '../guests/guests.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly guests: GuestsService,
  ) {}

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

      for (const room of params.dto.rooms) {
        const roomLine = await tx.reservationRoom.create({
          data: {
            reservationId: reservation.id,
            roomTypeId: room.roomTypeId,
            adults: room.adults,
            children: room.children,
            totalAmount: 0,
            currency: 'USD',
          },
        });

        await tx.reservationDailyRate.create({
          data: {
            reservationRoomId: roomLine.id,
            date: arrivalDate,
            rateAmount: 0,
          },
        });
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
      },
      ipAddress: params.ipAddress ?? null,
    });

    return created;
  }

  async findByIdForProperty(id: string, propertyId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id, propertyId },
      include: {
        rooms: true,
        guests: true,
        dailyRates: true,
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

    return updated;
  }
}

