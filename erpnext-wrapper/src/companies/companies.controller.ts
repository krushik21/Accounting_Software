import { Body, Controller, Get, HttpStatus, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { CompaniesService } from './companies.service.js';
import { CompanyContactDto, SetupCompanyDto } from './dto/company.dto.js';

@ApiTags('companies')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: true, description: "The Main Backend's company id" })
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @ApiOperation({
    summary:
      'Create the company in accounting (idempotent; safe to retry) – REQ-COM-001/004/005/007',
  })
  @Post()
  setup(@Req() req: AuthedRequest, @Body() dto: SetupCompanyDto) {
    return this.companies.setup(tenantOf(req), dto);
  }

  @ApiOperation({ summary: 'This tenant’s company reference' })
  @Get('current')
  current(@Req() req: AuthedRequest) {
    return this.companies.current(tenantOf(req));
  }

  @ApiOperation({ summary: 'Update address, phone, email – REQ-COM-006' })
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
