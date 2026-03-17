import { Reflector } from '@nestjs/core';
import { PermissionsGuard, PERMISSIONS_KEY } from '../permissions.guard';

describe('PermissionsGuard (unit)', () => {
  it('denies when user lacks permission', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['reservation.view']),
    } as unknown as Reflector;

    const prisma: any = {
      userPropertyAccess: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };

    const guard = new PermissionsGuard(reflector, prisma);

    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'user-1' },
          tenant: { propertyId: 'prop-1' },
        }),
      }),
    };

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      response: expect.objectContaining({
        message: 'Insufficient permissions',
      }),
    });
  });

  it('allows when permission present', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['reservation.view']),
    } as unknown as Reflector;

    const prisma: any = {
      userPropertyAccess: {
        findUnique: jest.fn().mockResolvedValue({
          role: {
            permissions: [
              { permission: { key: 'reservation.view' } },
            ],
          },
        }),
      },
    };

    const guard = new PermissionsGuard(reflector, prisma);

    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'user-1' },
          tenant: { propertyId: 'prop-1' },
        }),
      }),
    };

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});

