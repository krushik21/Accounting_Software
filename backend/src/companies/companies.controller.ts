import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { CompaniesService } from './companies.service.js';
import { CompanyContactDto, CreateCompanyDto } from './dto/company.dto.js';

@ApiTags('companies')
@ApiBearerAuth('user')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @ApiOperation({
    summary:
      'Set up the company (REQ-COM-001..005). Also creates it in accounting; check setupStatus (READY or FAILED).',
  })
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCompanyDto, @Req() req: Request) {
    return this.companies.create(user.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'The company and its setup status' })
  @Get('current')
  current() {
    return this.companies.current();
  }

  @ApiOperation({ summary: 'Change address, phone, email only (REQ-COM-006)' })
  @Patch('current')
  updateContact(
    @CurrentUser() user: AuthUser,
    @Body() dto: CompanyContactDto,
    @Req() req: Request,
  ) {
    return this.companies.updateContact(user.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry the accounting setup after a FAILED status (REQ-COM-007)' })
  @Post('current/retry-setup')
  @HttpCode(200)
  retry(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.companies.retrySetup(user.id, requestContext(req));
  }
}
