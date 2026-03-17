import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../prisma/prisma.service';

export interface TenantContext {
  organizationId: string;
  propertyId?: string;
}

declare global {
  namespace Express {
    interface Request {
      tenantContext?: TenantContext;
    }
  }
}

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    // Tenant resolution strategies:
    // 1. X-Property-Id header (most common for multi-property PMS)
    // 2. X-Organization-Id header
    // 3. Subdomain (e.g. grand-maldivian.hospitalix.com)
    // 4. JWT claims (resolved after auth guard)

    const propertyId = req.headers['x-property-id'] as string;
    const organizationId = req.headers['x-organization-id'] as string;

    if (propertyId) {
      // Validate property exists
      const property = await this.prisma.property.findUnique({
        where: { id: propertyId, deletedAt: null },
        select: { id: true, organizationId: true, status: true },
      });

      if (!property) {
        throw new UnauthorizedException('Invalid tenant context: property not found');
      }

      req.tenantContext = {
        organizationId: property.organizationId,
        propertyId: property.id,
      };
    } else if (organizationId) {
      req.tenantContext = { organizationId };
    }

    next();
  }
}
