import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FoliosService } from '../folios/folios.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { RefundPaymentDto } from './dto/refund-payment.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly folios: FoliosService,
  ) {}

  async createPayment(params: {
    dto: CreatePaymentDto;
    propertyId: string;
    actorUserId: string;
  }) {
    const { dto } = params;
    const folio = await this.prisma.folio.findFirst({
      where: { id: dto.folioId, propertyId: params.propertyId },
    });
    if (!folio) {
      throw new NotFoundException('Folio not found');
    }

    const method = await this.prisma.paymentMethod.findFirst({
      where: { id: dto.paymentMethodId, propertyId: params.propertyId, isActive: true },
    });
    if (!method) {
      throw new NotFoundException('Payment method not found');
    }

    const payment = await this.prisma.$transaction(async () => {
      const p = await this.prisma.payment.create({
        data: {
          propertyId: params.propertyId,
          folioId: folio.id,
          paymentMethodId: dto.paymentMethodId,
          amount: dto.amount,
          currency: dto.currency,
          status: 'captured',
          reference: dto.reference,
        },
      });

      await this.folios.postToFolio({
        folioId: folio.id,
        propertyId: params.propertyId,
        dto: {
          type: 'payment',
          code: method.code,
          amount: dto.amount,
          reference: dto.reference,
        } as any,
        actorUserId: params.actorUserId,
      });

      return p;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'PAYMENT_CAPTURED',
      entityType: 'payment',
      entityId: payment.id,
      afterState: {
        folioId: payment.folioId,
        amount: payment.amount,
        currency: payment.currency,
      },
    });

    return payment;
  }

  async getPaymentById(id: string, propertyId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id, propertyId },
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return payment;
  }

  async refundPayment(params: {
    id: string;
    propertyId: string;
    actorUserId: string;
    dto: RefundPaymentDto;
  }) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (params.dto.amount <= 0 || params.dto.amount > Number(payment.amount)) {
      throw new BadRequestException('Invalid refund amount');
    }

    const refund = await this.prisma.$transaction(async () => {
      const r = await this.prisma.refund.create({
        data: {
          paymentId: payment.id,
          amount: params.dto.amount,
        },
      });

      await this.folios.postToFolio({
        folioId: payment.folioId,
        propertyId: params.propertyId,
        dto: {
          type: 'refund',
          code: 'REFUND',
          amount: params.dto.amount,
          reference: `REFUND:${payment.id}`,
        } as any,
        actorUserId: params.actorUserId,
      });

      return r;
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'PAYMENT_REFUNDED',
      entityType: 'refund',
      entityId: refund.id,
      afterState: {
        paymentId: payment.id,
        amount: refund.amount,
      },
    });

    return refund;
  }
}

