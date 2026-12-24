import { Controller, Get, HttpStatus, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { ApiError, ApiServiceAuth, ApiSuccess } from '../common/api-responses.js';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { callContext } from '../connections/connection.context.js';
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
  @ApiSuccess(200, 'The Wrapper process is running', { status: 'ok', service: 'erpnext-wrapper' })
  @Public()
  @Get()
  live() {
    return { status: 'ok', service: 'erpnext-wrapper' };
  }

  /** Readiness: own database + ERPNext reachable + ERPNext credentials valid. Needs a service token. */
  @ApiOperation({ summary: 'Readiness: Wrapper DB, ERPNext reachable, ERPNext API key valid' })
  @ApiBearerAuth('service')
  @ApiSuccess(200, 'Wrapper database and ERPNext are reachable and the ERPNext API key works', {
    status: 'ready',
    checks: { database: true, erpnext: true, erpnextAuth: true },
    erpnextUser: 'erpnext-wrapper@accounting.local',
    caller: 'main-backend',
  })
  @ApiServiceAuth()
  @ApiError(503, 'Not ready: one of the checks failed (see the message)', 'ENGINE_UNAVAILABLE')
  @Get('ready')
  async ready(@Req() req: AuthedRequest) {
    const database = await this.prisma.isReachable();
    let erpnext = false;
    let erpnextUser: string | null = null;
    // The server's own ERPNext site, not a company's: readiness is about this service, and the
    // health check is not made for any company (one without a connection would fail it).
    await callContext.run({}, async () => {
      try {
        erpnext = await this.erpnext.ping();
        erpnextUser = await this.erpnext.getLoggedUser();
      } catch {
        // reported below as not ready
      }
    });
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
