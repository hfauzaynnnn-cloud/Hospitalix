import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Property, Organization, Prisma } from '@hospitalix/prisma';

@Injectable()
export class TenantsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async getOrganization(id: string): Promise<Organization> {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  async getProperty(id: string): Promise<Property> {
    const prop = await this.prisma.property.findUnique({ where: { id } });
    if (!prop) throw new NotFoundException('Property not found');
    return prop;
  }

  async createProperty(
    organizationId: string,
    data: Prisma.PropertyCreateWithoutOrganizationInput,
    actorId?: string,
  ): Promise<Property> {
    const property = await this.prisma.property.create({
      data: {
        ...data,
        organizationId,
      },
    });

    if (actorId) {
      await this.audit.recordEvent({
        actorId,
        action: 'CREATE',
        entityType: 'property',
        entityId: property.id,
        afterState: property as unknown as Record<string, unknown>,
      });
    }

    return property;
  }
}
