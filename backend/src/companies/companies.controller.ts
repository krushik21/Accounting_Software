import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { CompaniesService } from './companies.service.js';
import {
  CompanyContactDto,
  CreateCompanyDto,
  DeleteCompanyDto,
  ErpConnectionDto,
} from './dto/company.dto.js';
import { ApiError, ApiNotFound, ApiSuccess } from '../common/api-responses.js';
import { EX_COMPANY } from '../common/api-examples.js';

@ApiTags('companies')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @ApiOperation({
    summary:
      'Save the company (REQ-COM-001..005, 013). Without a connection it is saved first (awaitingConnection true) and set up in accounting once its ERPNext key is added with PUT /companies/current/connection; with a connection it is set up in the background at once.',
  })
  @ApiSuccess(
    201,
    'Company saved. Waiting for its ERPNext connection (awaitingConnection true), or set up in accounting in the background (syncStatus PENDING, then SUCCESS)',
    {
      ...EX_COMPANY,
      syncStatus: 'PENDING',
      accountingReady: false,
      accountingReadyAt: null,
      awaitingConnection: true,
      connection: {
        own: false,
        baseUrl: null,
        siteName: 'skt.example.com',
        keyHint: null,
        checkedAt: null,
      },
    },
  )
  @ApiError(
    400,
    'A field is not valid, or the GSTIN check digit / state does not match (reasons in details)',
    'VALIDATION_FAILED',
    'GSTIN is not valid',
  )
  @ApiError(
    409,
    'The company name, GSTIN, short code or ERPNext site name is already used by another company',
    'DUPLICATE',
  )
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCompanyDto, @Req() req: Request) {
    return this.companies.create(user.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'All companies (for the company picker after sign-in)' })
  @ApiSuccess(200, 'Every company with its sync status', [EX_COMPANY])
  @Get()
  list() {
    return this.companies.list();
  }

  @ApiOperation({
    summary:
      'The company being worked in: the one named in the X-Company-Id header (or the only one that exists)',
  })
  @ApiSuccess(200, 'The company with its sync status', EX_COMPANY)
  @ApiNotFound('Company (none set up yet)')
  @Get('current')
  current() {
    return this.companies.current();
  }

  @ApiOperation({
    summary:
      'Change address, phone, email only (REQ-COM-006). Saved at once; synced in the background.',
  })
  @ApiSuccess(200, 'Contact details saved; sent to accounting in the background', {
    ...EX_COMPANY,
    syncStatus: 'PENDING',
  })
  @ApiError(
    400,
    'A field is not valid, or a locked field (name, GSTIN, …) was sent',
    'VALIDATION_FAILED',
  )
  @ApiNotFound('Company (none set up yet)')
  @Patch('current')
  updateContact(
    @CurrentUser() user: AuthUser,
    @Body() dto: CompanyContactDto,
    @Req() req: Request,
  ) {
    return this.companies.updateContact(user.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Check a pasted ERPNext site and key before any company exists (REQ-COM-009). Saves nothing; the key is never stored or returned. For a company that exists, use POST /companies/current/connection/test.',
  })
  @ApiSuccess(200, 'Result of each check', {
    ok: true,
    checks: [{ id: 'address', label: 'ERPNext address', ok: true, message: 'ERPNext answered' }],
  })
  @Post('connection/test')
  @HttpCode(200)
  testConnection(
    @CurrentUser() user: AuthUser,
    @Body() dto: ErpConnectionDto,
    @Req() req: Request,
  ) {
    return this.companies.testConnection(user.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary:
      "Check a pasted ERPNext site and key for the company being worked in (REQ-COM-009). Saves nothing; the key is never stored or returned. A site that already belongs to this company is not reported as taken.",
  })
  @ApiSuccess(200, 'Result of each check', {
    ok: true,
    checks: [{ id: 'address', label: 'ERPNext address', ok: true, message: 'ERPNext answered' }],
  })
  @ApiNotFound('Company (none set up yet)')
  @Post('current/connection/test')
  @HttpCode(200)
  testCurrentConnection(
    @CurrentUser() user: AuthUser,
    @Body() dto: ErpConnectionDto,
    @Req() req: Request,
  ) {
    return this.companies.testCurrentConnection(user.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary:
      "Save the company's ERPNext address and key. For a company still waiting for its connection (REQ-COM-013) the key is tested and kept, and setup in accounting starts now. Afterwards it only replaces the key of the same address and site (REQ-COM-011); the key is tested first.",
  })
  @ApiSuccess(
    200,
    'Connection saved (setup in accounting starts), or key replaced (anything that was waiting on the old key is retried)',
    EX_COMPANY,
  )
  @ApiNotFound('Company (none set up yet)')
  @ApiError(
    400,
    'The address, site or key did not pass its checks (reasons in details)',
    'VALIDATION_FAILED',
  )
  @ApiError(
    409,
    'Company uses the shared site, a different site was given, or the site name belongs to another company',
    'CONFLICT_STATE',
  )
  @Put('current/connection')
  replaceConnection(
    @CurrentUser() user: AuthUser,
    @Body() dto: ErpConnectionDto,
    @Req() req: Request,
  ) {
    return this.companies.replaceConnection(user.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: "Where creating the company's ERPNext site stands (REQ-COM-017)",
  })
  @ApiSuccess(200, 'available is false when this server cannot create sites', {
    available: true,
    state: 'creating',
  })
  @ApiNotFound('Company (none set up yet)')
  @ApiError(409, 'The company already has its connection', 'CONFLICT_STATE')
  @Get('current/site')
  siteStatus(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.companies.siteStatus(user.id, requestContext(req));
  }

  @ApiOperation({
    summary:
      "Create the company's ERPNext site (REQ-COM-017). Call to start, and again once the state is ready: the key is then kept by the accounting service and setup starts.",
  })
  @ApiSuccess(200, 'Creating, failed, or connected (setup has started)', {
    available: true,
    state: 'creating',
  })
  @ApiNotFound('Company (none set up yet)')
  @ApiError(409, 'Already connected, the site name is taken, or sites cannot be created here', 'CONFLICT_STATE')
  @Post('current/site')
  @HttpCode(200)
  createSite(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.companies.createSite(user.id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Delete the company being worked in (REQ-COM-014). Only a company with nothing saved in it can be deleted; the name is typed again to confirm. Only the app\'s copy goes: the ERPNext site is not touched.',
  })
  @ApiSuccess(200, 'Company deleted', { deleted: true, name: 'Shree Krishna Textiles' })
  @ApiNotFound('Company (none set up yet)')
  @ApiError(
    400,
    'The typed name is not the name of this company',
    'VALIDATION_FAILED',
    'The name you typed is not the name of this company. Type it exactly to confirm.',
  )
  @ApiError(
    409,
    'The company already has saved records, or is being sent to ERPNext right now',
    'CONFLICT_STATE',
  )
  @Delete('current')
  @HttpCode(200)
  remove(@CurrentUser() user: AuthUser, @Body() dto: DeleteCompanyDto, @Req() req: Request) {
    return this.companies.remove(user.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry the company sync now after FAILED (REQ-COM-007)' })
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_COMPANY, syncStatus: 'PENDING' })
  @ApiNotFound('Company (none set up yet)')
  @ApiError(409, 'Nothing to retry: no failed sync for this company', 'CONFLICT_STATE')
  @Post('current/retry-sync')
  @HttpCode(200)
  retry() {
    return this.companies.retrySync();
  }
}
