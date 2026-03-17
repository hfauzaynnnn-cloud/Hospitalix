import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface CurrentTenantContext {
  propertyId: string;
  organizationId: string;
}

export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentTenantContext | null => {
    const request = ctx.switchToHttp().getRequest();
    return request.tenant ?? null;
  },
);

