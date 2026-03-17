import {
  BadRequestException,
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    if (req.path.startsWith('/api/v1/auth')) {
      return next();
    }

    const propertyId = req.header('X-Property-Id');
    if (!propertyId) {
      throw new BadRequestException({
        code: 'AUTH_003',
        message: 'X-Property-Id header is required',
      });
    }

    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: { organization: true },
    });

    if (!property) {
      throw new BadRequestException({
        code: 'AUTH_004',
        message: 'Invalid property context',
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).tenant = {
      propertyId: property.id,
      organizationId: property.organizationId,
    };

    next();
  }
}

