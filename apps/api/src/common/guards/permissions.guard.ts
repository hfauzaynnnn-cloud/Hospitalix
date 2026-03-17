import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../modules/prisma/prisma.service';

export const PERMISSIONS_KEY = 'permissions';

export const RequiresPermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as { id: string } | undefined;
    const tenant = request.tenant as { propertyId: string } | undefined;

    if (!user || !tenant) {
      throw new ForbiddenException({
        code: 'AUTH_001',
        message: 'Unauthorized',
      });
    }

    // Load effective permissions for this user + property from RBAC tables
    const access = await this.prisma.userPropertyAccess.findUnique({
      where: {
        userId_propertyId: {
          userId: user.id,
          propertyId: tenant.propertyId,
        },
      },
      include: {
        role: {
          include: {
            permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    const userPermissions: string[] =
      access?.role.permissions.map((rp) => rp.permission.key) ?? [];

    const hasAll = required.every((perm) => userPermissions.includes(perm));
    if (!hasAll) {
      throw new ForbiddenException({
        code: 'AUTH_002',
        message: 'Insufficient permissions',
      });
    }
    return true;
  }
}

