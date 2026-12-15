import { Body, Controller, Get, HttpStatus, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiEngineErrors,
  ApiServiceAuth,
  ApiSuccess,
  ApiTenantErrors,
} from '../common/api-responses.js';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { CompaniesService } from './companies.service.js';
import { CompanyContactDto, SetupCompanyDto } from './dto/company.dto.js';

@ApiTags('companies')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: true, description: "The Main Backend's company id" })
@ApiServiceAuth()
@ApiTenantErrors()
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @ApiOperation({
    summary:
      'Create the company in accounting (idempotent; safe to retry) – REQ-COM-001/004/005/007',
  })
  @ApiSuccess(201, 'The company exists in ERPNext (created now or already there)', {
    companyRef: 'Shree Krishna Textiles',
    financialYear: '2026-2027',
    status: 'READY',
  })
  @ApiEngineErrors()
  @Post()
  setup(@Req() req: AuthedRequest, @Body() dto: SetupCompanyDto) {
    return this.companies.setup(tenantOf(req), dto);
  }

  @ApiOperation({ summary: 'This tenant’s company reference' })
  @ApiSuccess(200, 'The ERPNext company name and its status in the Wrapper', {
    companyRef: 'Shree Krishna Textiles',
    status: 'ACTIVE',
  })
  @Get('current')
  current(@Req() req: AuthedRequest) {
    return this.companies.current(tenantOf(req));
  }

  @ApiOperation({ summary: 'Update address, phone, email – REQ-COM-006' })
  @ApiSuccess(200, 'Contact details saved in ERPNext', {
    companyRef: 'Shree Krishna Textiles',
    updated: true,
  })
  @ApiEngineErrors()
  @Put('current/contact')
  updateContact(@Req() req: AuthedRequest, @Body() dto: CompanyContactDto) {
    return this.companies.updateContact(tenantOf(req), dto);
  }
}

export function tenantOf(req: AuthedRequest): string {
  const tid = req.service?.tenantId;
  if (!tid || !req.header('x-tenant-id')) {
    throw new WrapperError(
      ErrorCode.VALIDATION_FAILED,
      'X-Tenant-Id header is required',
      HttpStatus.BAD_REQUEST,
    );
  }
  return tid;
}
