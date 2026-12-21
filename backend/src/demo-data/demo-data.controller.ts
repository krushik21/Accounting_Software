import { Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiError, ApiSuccess } from '../common/api-responses.js';
import { COMPANY_HEADER } from '../common/company-context.js';
import { DemoDataService } from './demo-data.service.js';

const EX_STATUS = {
  enabled: true,
  running: false,
  log: ['Purchases', '  ok    Purchase order, fully received (stock +300)'],
  error: null,
  finishedAt: '2026-12-21T11:00:00.000Z',
};

@ApiTags('demo-data')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('demo-data')
export class DemoDataController {
  constructor(private readonly demo: DemoDataService) {}

  @ApiOperation({ summary: 'Is demo data allowed here, and how is a load going' })
  @ApiSuccess(200, 'Status and progress', EX_STATUS)
  @Get('status')
  status() {
    return this.demo.status();
  }

  @ApiOperation({
    summary: 'Load sample documents in every state into the current company (development only)',
  })
  @ApiSuccess(202, 'Started; poll /demo-data/status', EX_STATUS)
  @ApiError(403, 'Switched off on this server (ALLOW_DEMO_DATA)', 'FORBIDDEN')
  @ApiError(409, 'A load is already running', 'CONFLICT_STATE')
  @HttpCode(202)
  @Post()
  start(@Req() req: Request) {
    const company = req.headers[COMPANY_HEADER];
    return this.demo.start(
      req.headers.authorization ?? '',
      typeof company === 'string' ? company : undefined,
    );
  }
}
