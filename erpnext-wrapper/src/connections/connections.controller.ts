import { Body, Controller, Delete, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiServiceAuth, ApiSuccess, ApiTenantErrors } from '../common/api-responses.js';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { tenantOf } from '../companies/companies.controller.js';
import { ConnectionDto, SiteDto } from './connections.dto.js';
import { ConnectionsService } from './connections.service.js';
import { SiteService } from './site.service.js';

@ApiTags('connection')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: "The Main Backend's company id" })
@ApiServiceAuth()
@ApiTenantErrors()
@Controller('connection')
export class ConnectionsController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly sites: SiteService,
  ) {}

  @ApiOperation({ summary: "Where the creation of the company's ERPNext site stands" })
  @ApiSuccess(200, 'available is false when no site helper is set up', {
    available: true,
    state: 'creating',
  })
  @Get('site')
  siteStatus(@Req() req: AuthedRequest, @Query() dto: SiteDto) {
    return this.sites.status(tenantOf(req), dto.siteName);
  }

  @ApiOperation({
    summary:
      "Create the company's ERPNext site, or, once created, take its key and save the connection. The key is never returned.",
  })
  @ApiSuccess(200, 'Creating, failed, or connected', {
    available: true,
    state: 'connected',
    connection: {
      baseUrl: 'http://acme.localhost:8080',
      siteName: 'acme.localhost',
      keyHint: '…a1b2',
    },
  })
  @HttpCode(200)
  @Post('site')
  createSite(@Req() req: AuthedRequest, @Body() dto: SiteDto) {
    return this.sites.create(tenantOf(req), dto.siteName);
  }

  @ApiOperation({ summary: 'Check a pasted ERPNext site and key (saves nothing)' })
  @ApiSuccess(200, 'Result of each check', {
    ok: true,
    checks: [{ id: 'address', label: 'ERPNext address', ok: true, message: 'ERPNext answered' }],
  })
  @HttpCode(200)
  @Post('test')
  test(@Req() req: AuthedRequest, @Body() dto: ConnectionDto) {
    return this.connections.test(dto, req.service?.tenantId);
  }

  @ApiOperation({
    summary: "The company's ERPNext site (the key is never returned, only its last 4 characters)",
  })
  @ApiSuccess(200, 'The connection, or null', {
    baseUrl: 'https://erp.example.com',
    siteName: 'acme.localhost',
    keyHint: '…a1b2',
    sharedDefault: false,
  })
  @Get()
  get(@Req() req: AuthedRequest) {
    return this.connections.describe(tenantOf(req));
  }

  @ApiOperation({ summary: 'Test and save (or replace) the company’s ERPNext site and key' })
  @ApiSuccess(200, 'Saved connection', {
    baseUrl: 'https://erp.example.com',
    siteName: 'acme.localhost',
    keyHint: '…a1b2',
  })
  @Put()
  save(@Req() req: AuthedRequest, @Body() dto: ConnectionDto) {
    return this.connections.save(tenantOf(req), dto);
  }

  @ApiOperation({ summary: 'Remove a connection saved for a company that was never created' })
  @ApiSuccess(200, 'Removed', { removed: true })
  @Delete()
  async discard(@Req() req: AuthedRequest) {
    await this.connections.discard(tenantOf(req));
    return { removed: true };
  }

  @ApiOperation({
    summary:
      'Forget a company the app has deleted: removes its registration and saved key. Nothing in ERPNext is deleted.',
  })
  @ApiSuccess(200, 'Forgotten', { removed: true })
  @Delete('forget')
  async forget(@Req() req: AuthedRequest) {
    await this.connections.forget(tenantOf(req));
    return { removed: true };
  }
}
