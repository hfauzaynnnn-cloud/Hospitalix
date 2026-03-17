import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class GuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findOrCreateGuestForProperty(params: {
    propertyId: string;
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const { propertyId, email } = params;

    if (email) {
      const existing = await this.prisma.guestProfile.findFirst({
        where: {
          propertyId,
          email,
        },
      });
      if (existing) {
        return existing;
      }
    }

    const created = await this.prisma.guestProfile.create({
      data: {
        propertyId,
        firstName: params.firstName,
        lastName: params.lastName,
        email: params.email,
        phone: params.phone,
      },
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId ?? null,
      propertyId,
      action: 'GUEST_PROFILE_CREATED',
      entityType: 'guest_profile',
      entityId: created.id,
      beforeState: null,
      afterState: {
        firstName: created.firstName,
        lastName: created.lastName,
        email: created.email,
        phone: created.phone,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return created;
  }
}

