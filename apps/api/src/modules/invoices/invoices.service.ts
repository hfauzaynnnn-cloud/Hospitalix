import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { IssueInvoiceDto } from './dto/issue-invoice.dto';

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async issueInvoice(params: {
    dto: IssueInvoiceDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;

    const folio = await this.prisma.folio.findFirst({
      where: { id: dto.folioId, propertyId: params.propertyId },
      include: { postings: true },
    });
    if (!folio) {
      throw new NotFoundException('Folio not found');
    }

    const existing = await this.prisma.invoice.findFirst({
      where: { folioId: folio.id },
    });
    if (existing) {
      throw new BadRequestException('Invoice already issued for folio');
    }

    const total = folio.postings.reduce((sum, p) => {
      if (p.isVoid) return sum;
      if (p.type === 'charge' || p.type === 'refund') {
        return sum + Number(p.amount);
      }
      return sum - Number(p.amount);
    }, 0);

    const invoice = await this.prisma.$transaction(async (tx) => {
      const seq = await tx.documentSequence.upsert({
        where: {
          propertyId_type: {
            propertyId: params.propertyId,
            type: 'invoice',
          },
        },
        update: { lastNumber: { increment: 1 } },
        create: {
          propertyId: params.propertyId,
          type: 'invoice',
          prefix: 'INV',
          lastNumber: 1,
        },
      });

      const number = `${seq.prefix}-${seq.lastNumber.toString().padStart(6, '0')}`;

      const inv = await tx.invoice.create({
        data: {
          propertyId: params.propertyId,
          folioId: folio.id,
          number,
          status: 'issued',
        },
      });

      await tx.invoiceLine.create({
        data: {
          invoiceId: inv.id,
          description: 'Folio balance',
          amount: total,
        },
      });

      return inv;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'INVOICE_ISSUED',
      entityType: 'invoice',
      entityId: invoice.id,
      afterState: {
        folioId: invoice.folioId,
        number: invoice.number,
      },
    });

    return invoice;
  }

  async getInvoiceById(id: string, propertyId: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, propertyId },
      include: {
        lines: true,
        taxLines: true,
      },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    return invoice;
  }
}

