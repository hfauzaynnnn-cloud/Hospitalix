import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class CashierService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async openShift(params: { propertyId: string; userId: string }) {
    const existing = await this.prisma.cashierShift.findFirst({
      where: {
        propertyId: params.propertyId,
        userId: params.userId,
        closedAt: null,
      },
    });
    if (existing) {
      throw new BadRequestException('Existing open shift');
    }

    const shift = await this.prisma.cashierShift.create({
      data: {
        propertyId: params.propertyId,
        userId: params.userId,
        openedAt: new Date(),
      },
    });

    await this.audit.recordEvent({
      actorId: params.userId,
      propertyId: params.propertyId,
      action: 'CASHIER_SHIFT_OPENED',
      entityType: 'cashier_shift',
      entityId: shift.id,
      afterState: {
        openedAt: shift.openedAt,
      },
    });

    return shift;
  }

  async closeShift(params: { id: string; propertyId: string; userId: string }) {
    const shift = await this.prisma.cashierShift.findFirst({
      where: { id: params.id, propertyId: params.propertyId },
    });
    if (!shift) {
      throw new NotFoundException('Shift not found');
    }
    if (shift.userId !== params.userId) {
      throw new BadRequestException('Cannot close another user shift');
    }
    if (shift.closedAt) {
      throw new BadRequestException('Shift already closed');
    }

    const updated = await this.prisma.cashierShift.update({
      where: { id: shift.id },
      data: { closedAt: new Date() },
    });

    await this.audit.recordEvent({
      actorId: params.userId,
      propertyId: params.propertyId,
      action: 'CASHIER_SHIFT_CLOSED',
      entityType: 'cashier_shift',
      entityId: updated.id,
      beforeState: { closedAt: null },
      afterState: { closedAt: updated.closedAt },
    });

    return updated;
  }

  async getShiftById(id: string, propertyId: string) {
    const shift = await this.prisma.cashierShift.findFirst({
      where: { id, propertyId },
      include: { },
    });
    if (!shift) {
      throw new NotFoundException('Shift not found');
    }
    return shift;
  }
}

