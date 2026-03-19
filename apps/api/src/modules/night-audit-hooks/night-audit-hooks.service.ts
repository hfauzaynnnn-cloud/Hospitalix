import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FoliosService } from '../folios/folios.service';

@Injectable()
export class NightAuditHooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly folios: FoliosService,
  ) {}

  async postRoomAndTaxForStay(params: {
    folioId: string;
    propertyId: string;
    roomAmount: number;
    taxAmount: number;
    businessDate: Date;
    actorUserId: string;
  }) {
    const folio = await this.prisma.folio.findFirst({
      where: { id: params.folioId, propertyId: params.propertyId },
    });
    if (!folio) return;

    await this.folios.postToFolio({
      folioId: params.folioId,
      propertyId: params.propertyId,
      dto: {
        type: 'charge',
        code: 'ROOM_RATE',
        amount: params.roomAmount,
        reference: `NIGHT_AUDIT:${params.businessDate.toISOString().slice(0, 10)}`,
      } as any,
      actorUserId: params.actorUserId,
      businessDate: params.businessDate,
    });

    if (params.taxAmount > 0) {
      await this.folios.postToFolio({
        folioId: params.folioId,
        propertyId: params.propertyId,
        dto: {
          type: 'charge',
          code: 'TAX',
          amount: params.taxAmount,
          reference: `NIGHT_AUDIT_TAX:${params.businessDate
            .toISOString()
            .slice(0, 10)}`,
        } as any,
        actorUserId: params.actorUserId,
        businessDate: params.businessDate,
      });
    }

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'NIGHT_AUDIT_POSTINGS_CREATED',
      entityType: 'folio',
      entityId: params.folioId,
      afterState: {
        roomAmount: params.roomAmount,
        taxAmount: params.taxAmount,
        businessDate: params.businessDate,
      },
    });
  }
}

