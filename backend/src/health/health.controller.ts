import { Controller, Get, HttpStatus, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { CORRELATION_HEADER } from '../common/correlation-id.middleware.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Public } from '../auth/public.decorator.js';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingEngineClient,
  ) {}

  /** Liveness: the process is up. */
  @ApiOperation({ summary: 'Liveness: the backend process is up' })
  @Get()
  live() {
    return { status: 'ok', service: 'backend' };
  }

  /**
   * Readiness of the whole chain: own DB, and Wrapper ready (Wrapper DB + ERPNext + ERPNext key).
   * Public (no login) so monitoring can call it; it returns only true/false checks.
   */
  @ApiOperation({ summary: 'Readiness: own DB + Wrapper + ERPNext chain (SETUP-010)' })
  @Get('ready')
  async ready(@Req() req: Request) {
    const correlationId = String(req.headers[CORRELATION_HEADER] ?? '');
    const database = await this.prisma.isReachable();
    let accountingEngine = false;
    let engineChecks: Record<string, boolean> | null = null;
    try {
      const r = await this.accounting.ready({ correlationId });
      engineChecks = r.checks;
      accountingEngine = r.status === 'ready';
    } catch {
      // reported below
    }
    const checks = { database, accountingEngine };
    if (!database || !accountingEngine) {
      throw new AppError(
        ErrorCode.ACCOUNTING_ENGINE_ERROR,
        `Not ready: ${JSON.stringify(checks)}`,
        HttpStatus.SERVICE_UNAVAILABLE,
        true,
      );
    }
    return { status: 'ready', checks, accountingEngineChecks: engineChecks };
  }
}
