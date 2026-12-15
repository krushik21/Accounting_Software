import { Controller, Get, HttpStatus, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erpnext: ErpNextClient,
  ) {}

  /** Liveness: the process is up. No auth, no dependencies. */
  @ApiOperation({ summary: 'Liveness (no token needed)' })
  @Public()
  @Get()
  live() {
    return { status: 'ok', service: 'erpnext-wrapper' };
  }

  /** Readiness: own database + ERPNext reachable + ERPNext credentials valid. Needs a service token. */
  @ApiOperation({ summary: 'Readiness: Wrapper DB, ERPNext reachable, ERPNext API key valid' })
  @ApiBearerAuth('service')
  @Get('ready')
  async ready(@Req() req: AuthedRequest) {
    const database = await this.prisma.isReachable();
    let erpnext = false;
    let erpnextUser: string | null = null;
    try {
      erpnext = await this.erpnext.ping();
      erpnextUser = await this.erpnext.getLoggedUser();
    } catch {
      // reported below as not ready
    }
    const checks = { database, erpnext, erpnextAuth: erpnextUser !== null };
    if (!Object.values(checks).every(Boolean)) {
      throw new WrapperError(
        ErrorCode.ENGINE_UNAVAILABLE,
        `Not ready: ${JSON.stringify(checks)}`,
        HttpStatus.SERVICE_UNAVAILABLE,
        true,
      );
    }
    return { status: 'ready', checks, erpnextUser, caller: req.service?.serviceId };
  }
}
