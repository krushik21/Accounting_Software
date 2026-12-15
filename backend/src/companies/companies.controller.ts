import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { CompaniesService } from './companies.service.js';
import { CompanyContactDto, CreateCompanyDto } from './dto/company.dto.js';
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
      'Set up the company (REQ-COM-001..005). Also creates it in accounting; check setupStatus (READY or FAILED).',
  })
  @ApiSuccess(
    201,
    'Company saved; it is set up in accounting in the background (syncStatus PENDING, then SUCCESS)',
    { ...EX_COMPANY, syncStatus: 'PENDING', accountingReady: false, accountingReadyAt: null },
  )
  @ApiError(
    400,
    'A field is not valid, or the GSTIN check digit / state does not match (reasons in details)',
    'VALIDATION_FAILED',
    'GSTIN is not valid',
  )
  @ApiError(409, 'A company is already set up (first release allows one)', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCompanyDto, @Req() req: Request) {
    return this.companies.create(user.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'The company, its syncStatus and whether accounting is ready' })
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
