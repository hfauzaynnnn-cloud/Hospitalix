import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TaxEngineService } from '../tax-engine/tax-engine.service';
import { PostFolioPostingDto, FolioPostingType } from './dto/post-charge.dto';

@Injectable()
export class FoliosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly taxEngine?: TaxEngineService,
  ) {}

  async openFolioForReservation(params: {
    reservationId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: params.reservationId, propertyId: params.propertyId },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found for folio');
    }

    const folio = await this.prisma.folio.create({
      data: {
        propertyId: params.propertyId,
        reservationId: reservation.id,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'FOLIO_OPENED',
      entityType: 'folio',
      entityId: folio.id,
      afterState: { reservationId: reservation.id },
    });

    return folio;
  }

  getFolioByIdForProperty(id: string, propertyId: string) {
    return this.prisma.folio.findFirst({
      where: { id, propertyId },
      include: {
        postings: true,
      },
    });
  }

  async postToFolio(params: {
    folioId: string;
    propertyId: string;
    dto: PostFolioPostingDto;
    actorUserId: string;
    businessDate?: Date;
  }) {
    const folio = await this.prisma.folio.findFirst({
      where: { id: params.folioId, propertyId: params.propertyId },
    });
    if (!folio) {
      throw new NotFoundException('Folio not found');
    }

    if (folio.status !== 'open') {
      throw new BadRequestException('Cannot post to closed folio');
    }

    const amount = params.dto.amount;
    const posting = await this.prisma.$transaction(async (tx) => {
      const created = await tx.folioPosting.create({
        data: {
          folioId: folio.id,
          type: params.dto.type,
          code: params.dto.code,
          amount,
          reference: params.dto.reference,
          businessDate: params.businessDate ?? new Date(),
        },
      });

      const currentBalance = Number(folio.balance);
      const newBalance =
        params.dto.type === FolioPostingType.charge ||
        params.dto.type === FolioPostingType.refund
          ? currentBalance + amount
          : currentBalance - amount;

      await tx.folio.update({
        where: { id: folio.id },
        data: { balance: newBalance },
      });

      return created;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'FOLIO_POSTING_CREATED',
      entityType: 'folio_posting',
      entityId: posting.id,
      afterState: {
        folioId: params.folioId,
        type: params.dto.type,
        code: params.dto.code,
        amount,
      },
    });

    // Auto-post tax lines for charge postings
    if (
      this.taxEngine &&
      params.dto.type === FolioPostingType.charge &&
      !params.dto.code.startsWith('TAX_')
    ) {
      try {
        const taxBreakdown = await this.taxEngine.calculateTax({
          propertyId: params.propertyId,
          amount,
          postingCode: params.dto.code,
        });

        if (taxBreakdown.totalTax > 0) {
          for (const line of taxBreakdown.lines) {
            if (line.taxAmount > 0) {
              await this.postToFolio({
                folioId: params.folioId,
                propertyId: params.propertyId,
                dto: {
                  type: FolioPostingType.charge,
                  code: `TAX_${line.taxCode}`,
                  amount: line.taxAmount,
                  reference: `TAX:${posting.id}:${line.taxCode}`,
                },
                actorUserId: params.actorUserId,
                businessDate: params.businessDate,
              });
            }
          }
        }
      } catch {
        // Tax engine failures must not block the main posting
      }
    }

    return posting;
  }

  async reversePosting(params: {
    folioId: string;
    postingId: string;
    propertyId: string;
    actorUserId: string;
  }) {
    const posting = await this.prisma.folioPosting.findFirst({
      where: {
        id: params.postingId,
        folioId: params.folioId,
      },
    });
    if (!posting) {
      throw new NotFoundException('Posting not found');
    }
    if (posting.isVoid) {
      throw new BadRequestException('Posting already voided');
    }

    const folio = await this.prisma.folio.findFirst({
      where: { id: params.folioId, propertyId: params.propertyId },
    });
    if (!folio) {
      throw new NotFoundException('Folio not found');
    }

    const reversalAmount = Number(posting.amount) * -1;

    const reversal = await this.prisma.$transaction(async (tx) => {
      const rev = await tx.folioPosting.create({
        data: {
          folioId: folio.id,
          type: 'adjustment',
          code: posting.code,
          amount: reversalAmount,
          reference: `REVERSAL:${posting.id}`,
          businessDate: posting.businessDate,
          parentPostingId: posting.id,
        },
      });

      await tx.folioPosting.update({
        where: { id: posting.id },
        data: { isVoid: true, voidedById: params.actorUserId },
      });

      const newBalance = Number(folio.balance) + reversalAmount;

      await tx.folio.update({
        where: { id: folio.id },
        data: { balance: newBalance },
      });

      return rev;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'FOLIO_POSTING_REVERSED',
      entityType: 'folio_posting',
      entityId: posting.id,
      beforeState: { isVoid: false },
      afterState: { isVoid: true, reversalId: reversal.id },
    });

    return reversal;
  }
}

