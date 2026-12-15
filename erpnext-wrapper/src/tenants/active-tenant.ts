import { HttpStatus } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** The tenant's registry row; fails when the company is not set up in accounting or is inactive. */
export async function requireActiveTenant(prisma: PrismaService, tenantId: string) {
  const tenant = await prisma.tenant.findUnique({ where: { tenantId } });
  if (!tenant)
    throw new WrapperError(
      ErrorCode.TENANT_NOT_FOUND,
      'Company is not set up in accounting',
      HttpStatus.NOT_FOUND,
    );
  if (tenant.status !== 'ACTIVE')
    throw new WrapperError(ErrorCode.TENANT_INACTIVE, 'Company is inactive', HttpStatus.FORBIDDEN);
  return tenant;
}
