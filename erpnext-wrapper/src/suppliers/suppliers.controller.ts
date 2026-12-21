import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import {
  ApiEngineErrors,
  ApiServiceAuth,
  ApiSuccess,
  ApiTenantErrors,
} from '../common/api-responses.js';
import { tenantOf } from '../companies/companies.controller.js';
import { SupplierBankAccountDto, SupplierDto, TdsAccountDto } from './dto/suppliers.dto.js';
import { SuppliersService } from './suppliers.service.js';

@ApiTags('suppliers')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: true, description: "The Main Backend's company id" })
@ApiServiceAuth()
@ApiTenantErrors()
@Controller()
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @ApiOperation({ summary: 'List Tax Withholding Categories with rates from ERPNext – REQ-SUP-007' })
  @ApiSuccess(200, 'TDS sections and rates', {
    sections: [
      {
        name: '194C - Contractors',
        categoryName: '194C - Contractors',
        rates: [{ rate: 1, singleThreshold: 30000, cumulativeThreshold: 100000, fromDate: '2025-04-01', toDate: null }],
      },
    ],
  })
  @ApiEngineErrors(false)
  @Get('tds-sections')
  listTdsSections(@Req() req: AuthedRequest) {
    return this.suppliers.listTdsSections(tenantOf(req));
  }

  @ApiOperation({ summary: 'Ensure company TDS payable ledger row exists on section – REQ-SUP-007' })
  @ApiSuccess(200, 'TDS section linked to company ledger', { erpName: '194C - Contractors' })
  @ApiEngineErrors()
  @Put('tds-sections/:name/account')
  linkTdsAccount(
    @Req() req: AuthedRequest,
    @Param('name') name: string,
    @Body() dto: TdsAccountDto,
  ) {
    return this.suppliers.linkTdsAccount(tenantOf(req), decodeURIComponent(name), dto);
  }

  @ApiOperation({ summary: 'Upsert Supplier with addresses and contacts – REQ-SUP-001..003, 011' })
  @ApiSuccess(200, 'Supplier, addresses and contacts match the request', {
    erpName: 'Ramesh Textile Mills Pvt Ltd',
    addresses: [{ ref: 'uuid', erpName: 'Head office-Billing' }],
    contacts: [{ ref: 'uuid', erpName: 'Ramesh Patel-Ramesh Textile Mills Pvt Ltd' }],
  })
  @ApiEngineErrors()
  @Put('suppliers/:ref')
  upsertSupplier(
    @Req() req: AuthedRequest,
    @Param('ref', ParseUUIDPipe) _ref: string,
    @Body() dto: SupplierDto,
  ) {
    return this.suppliers.upsertSupplier(tenantOf(req), dto);
  }

  @ApiOperation({ summary: 'Upsert Supplier Bank Account – REQ-SUP-004, 011' })
  @ApiSuccess(200, 'Supplier bank account matches the request', {
    erpBankAccount: 'Ramesh Textile Mills - HDFC Bank',
  })
  @ApiEngineErrors()
  @Put('suppliers/:ref/bank-accounts/:bankRef')
  upsertBankAccount(
    @Req() req: AuthedRequest,
    @Param('ref', ParseUUIDPipe) _ref: string,
    @Param('bankRef', ParseUUIDPipe) _bankRef: string,
    @Body() dto: SupplierBankAccountDto,
  ) {
    return this.suppliers.upsertBankAccount(tenantOf(req), dto);
  }
}
