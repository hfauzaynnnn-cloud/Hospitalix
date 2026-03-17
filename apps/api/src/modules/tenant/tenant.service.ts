import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TenantService {
  constructor(private readonly prisma: PrismaService) {}

  createOrganizationAndProperty(input: {
    organizationName: string;
    organizationSlug: string;
    propertyName: string;
    timezone?: string;
    currency?: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          id: crypto.randomUUID(),
          name: input.organizationName,
          slug: input.organizationSlug,
        },
      });

      const property = await tx.property.create({
        data: {
          id: crypto.randomUUID(),
          organizationId: organization.id,
          name: input.propertyName,
          timezone: input.timezone ?? 'UTC',
          currency: input.currency ?? 'USD',
        },
      });

      await tx.propertySettings.create({
        data: {
          propertyId: property.id,
        },
      });

      return { organization, property };
    });
  }
}

