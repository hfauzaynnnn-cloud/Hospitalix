import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AdvancedFolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Folio Split ──────────────────────────────────────────
  async splitFolio(params: {
    folioId: string;
    propertyId: string;
    postingIds: string[];
    label?: string;
    actorUserId: string;
  }) {
    const sourceFolio = await this.prisma.folio.findFirst({
      where: { id: params.folioId, propertyId: params.propertyId },
      include: { postings: true },
    });
    if (!sourceFolio) {
      throw new NotFoundException({ code: 'FOLIO_404', message: 'Folio not found' });
    }
    if (sourceFolio.status !== 'open') {
      throw new BadRequestException({ code: 'FOLIO_001', message: 'Cannot split a closed folio' });
    }
    if (!params.postingIds.length) {
      throw new BadRequestException({ code: 'FOLIO_002', message: 'Must specify at least one posting to split' });
    }

    // Validate all postingIds belong to this folio and are not voided
    const postingsToMove = sourceFolio.postings.filter(
      (p) => params.postingIds.includes(p.id) && !p.isVoid,
    );
    if (postingsToMove.length !== params.postingIds.length) {
      throw new BadRequestException({
        code: 'FOLIO_003',
        message: 'One or more postings not found, already voided, or do not belong to this folio',
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Create new folio for the same reservation
      const newFolio = await tx.folio.create({
        data: {
          propertyId: params.propertyId,
          reservationId: sourceFolio.reservationId,
          balance: 0,
        },
      });

      let sourceBalanceAdjustment = 0;
      let targetBalance = 0;

      for (const posting of postingsToMove) {
        const amount = Number(posting.amount);

        // Reverse the posting on the source folio (immutable pattern)
        await tx.folioPosting.create({
          data: {
            folioId: sourceFolio.id,
            type: 'adjustment',
            code: posting.code,
            amount: amount * -1,
            reference: `SPLIT_OUT:${posting.id}→${newFolio.id}`,
            businessDate: posting.businessDate,
            parentPostingId: posting.id,
          },
        });

        // Mark original as voided
        await tx.folioPosting.update({
          where: { id: posting.id },
          data: { isVoid: true, voidedById: params.actorUserId },
        });

        // Re-create the posting on the new folio
        await tx.folioPosting.create({
          data: {
            folioId: newFolio.id,
            type: posting.type,
            code: posting.code,
            amount: amount,
            reference: `SPLIT_IN:${posting.id}←${sourceFolio.id}`,
            businessDate: posting.businessDate,
          },
        });

        // Calculate balance adjustments
        if (posting.type === 'charge' || posting.type === 'refund') {
          sourceBalanceAdjustment -= amount;
          targetBalance += amount;
        } else {
          // payment or adjustment reduces balance
          sourceBalanceAdjustment += amount;
          targetBalance -= amount;
        }
      }

      // 2. Update balances
      await tx.folio.update({
        where: { id: sourceFolio.id },
        data: { balance: Number(sourceFolio.balance) + sourceBalanceAdjustment },
      });
      await tx.folio.update({
        where: { id: newFolio.id },
        data: { balance: targetBalance },
      });

      return { newFolioId: newFolio.id, movedCount: postingsToMove.length, targetBalance };
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'FOLIO_SPLIT',
      entityType: 'folio',
      entityId: params.folioId,
      afterState: {
        newFolioId: result.newFolioId,
        movedPostings: params.postingIds,
        label: params.label,
      },
    });

    return result;
  }

  // ── Posting Transfer ─────────────────────────────────────
  async transferPosting(params: {
    folioId: string;
    postingId: string;
    targetFolioId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    if (params.folioId === params.targetFolioId) {
      throw new BadRequestException({
        code: 'FOLIO_010',
        message: 'Cannot transfer to the same folio',
      });
    }

    const [sourceFolio, targetFolio] = await Promise.all([
      this.prisma.folio.findFirst({
        where: { id: params.folioId, propertyId: params.propertyId },
      }),
      this.prisma.folio.findFirst({
        where: { id: params.targetFolioId, propertyId: params.propertyId },
      }),
    ]);

    if (!sourceFolio) {
      throw new NotFoundException({ code: 'FOLIO_404', message: 'Source folio not found' });
    }
    if (!targetFolio) {
      throw new NotFoundException({ code: 'FOLIO_404', message: 'Target folio not found' });
    }
    if (sourceFolio.status !== 'open') {
      throw new BadRequestException({ code: 'FOLIO_011', message: 'Source folio is not open' });
    }
    if (targetFolio.status !== 'open') {
      throw new BadRequestException({ code: 'FOLIO_012', message: 'Target folio is not open' });
    }

    const posting = await this.prisma.folioPosting.findFirst({
      where: { id: params.postingId, folioId: params.folioId },
    });
    if (!posting) {
      throw new NotFoundException({ code: 'FOLIO_013', message: 'Posting not found on source folio' });
    }
    if (posting.isVoid) {
      throw new BadRequestException({ code: 'FOLIO_014', message: 'Cannot transfer a voided posting' });
    }

    const amount = Number(posting.amount);

    const result = await this.prisma.$transaction(async (tx) => {
      // Reverse on source
      const reversal = await tx.folioPosting.create({
        data: {
          folioId: sourceFolio.id,
          type: 'adjustment',
          code: posting.code,
          amount: amount * -1,
          reference: `TRANSFER_OUT:${posting.id}→${targetFolio.id}`,
          businessDate: posting.businessDate,
          parentPostingId: posting.id,
        },
      });

      await tx.folioPosting.update({
        where: { id: posting.id },
        data: { isVoid: true, voidedById: params.actorUserId },
      });

      // Re-create on target
      const newPosting = await tx.folioPosting.create({
        data: {
          folioId: targetFolio.id,
          type: posting.type,
          code: posting.code,
          amount,
          reference: `TRANSFER_IN:${posting.id}←${sourceFolio.id}`,
          businessDate: posting.businessDate,
        },
      });

      // Update balances
      let sourceAdj: number;
      let targetAdj: number;
      if (posting.type === 'charge' || posting.type === 'refund') {
        sourceAdj = -amount;
        targetAdj = amount;
      } else {
        sourceAdj = amount;
        targetAdj = -amount;
      }

      await tx.folio.update({
        where: { id: sourceFolio.id },
        data: { balance: Number(sourceFolio.balance) + sourceAdj },
      });
      await tx.folio.update({
        where: { id: targetFolio.id },
        data: { balance: Number(targetFolio.balance) + targetAdj },
      });

      return { reversalId: reversal.id, newPostingId: newPosting.id };
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'FOLIO_POSTING_TRANSFERRED',
      entityType: 'folio_posting',
      entityId: params.postingId,
      beforeState: { folioId: params.folioId },
      afterState: {
        targetFolioId: params.targetFolioId,
        reversalId: result.reversalId,
        newPostingId: result.newPostingId,
      },
    });

    return result;
  }

  // ── Settlement Check ─────────────────────────────────────
  async settlementCheck(params: {
    folioId: string;
    propertyId: string;
  }) {
    const folio = await this.prisma.folio.findFirst({
      where: { id: params.folioId, propertyId: params.propertyId },
      include: { postings: true },
    });
    if (!folio) {
      throw new NotFoundException({ code: 'FOLIO_404', message: 'Folio not found' });
    }

    const balance = Number(folio.balance);
    const totalCharges = folio.postings
      .filter((p) => !p.isVoid && (p.type === 'charge' || p.type === 'refund'))
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const totalPayments = folio.postings
      .filter((p) => !p.isVoid && p.type === 'payment')
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const totalAdjustments = folio.postings
      .filter((p) => !p.isVoid && p.type === 'adjustment')
      .reduce((sum, p) => sum + Number(p.amount), 0);

    return {
      folioId: folio.id,
      balance,
      isSettled: Math.abs(balance) < 0.01,
      totalCharges,
      totalPayments,
      totalAdjustments,
      postingCount: folio.postings.filter((p) => !p.isVoid).length,
    };
  }

  // ── Reservation checkout balance check ───────────────────
  async checkReservationSettlement(params: {
    reservationId: string;
    propertyId: string;
  }): Promise<{ canCheckOut: boolean; unsettledFolios: Array<{ folioId: string; balance: number }> }> {
    const folios = await this.prisma.folio.findMany({
      where: {
        reservationId: params.reservationId,
        propertyId: params.propertyId,
        status: 'open',
      },
    });

    const unsettledFolios = folios
      .filter((f) => Math.abs(Number(f.balance)) >= 0.01)
      .map((f) => ({ folioId: f.id, balance: Number(f.balance) }));

    return {
      canCheckOut: unsettledFolios.length === 0,
      unsettledFolios,
    };
  }

  // ── Checkout Override ────────────────────────────────────
  async checkoutOverride(params: {
    reservationId: string;
    propertyId: string;
    actorUserId: string;
    reason: string;
  }) {
    // Verify reservation exists and is checked_in
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: params.reservationId, propertyId: params.propertyId },
    });
    if (!reservation) {
      throw new NotFoundException({ code: 'RES_404', message: 'Reservation not found' });
    }
    if (reservation.status !== 'checked_in') {
      throw new BadRequestException({
        code: 'RES_022',
        message: 'Only checked-in reservations can be checked out',
      });
    }

    // Check settlement status
    const settlement = await this.checkReservationSettlement({
      reservationId: params.reservationId,
      propertyId: params.propertyId,
    });

    // Perform the checkout (same transaction pattern as ReservationsService)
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
          reason: `checkout_override: ${params.reason}`,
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
      action: 'CHECKOUT_OVERRIDE',
      entityType: 'reservation',
      entityId: updated.id,
      beforeState: {
        status: reservation.status,
        unsettledFolios: settlement.unsettledFolios,
      },
      afterState: {
        status: updated.status,
        reason: params.reason,
        overrideApplied: !settlement.canCheckOut,
      },
    });

    return {
      reservation: updated,
      overrideApplied: !settlement.canCheckOut,
      unsettledFolios: settlement.unsettledFolios,
    };
  }
}
