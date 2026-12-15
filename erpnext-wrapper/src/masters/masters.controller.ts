import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { tenantOf } from '../companies/companies.controller.js';
import { BankAccountDto, ListEntryDto, PaymentTermsDto, SettingsDto } from './dto/masters.dto.js';
import { MastersService } from './masters.service.js';

@ApiTags('masters')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: true, description: "The Main Backend's company id" })
@Controller('masters')
export class MastersController {
  constructor(private readonly masters: MastersService) {}

  @ApiOperation({ summary: 'What accounting still lacks before the first invoice – REQ-MST-001' })
  @Get('readiness')
  readiness(@Req() req: AuthedRequest) {
    return this.masters.readiness(tenantOf(req));
  }

  @ApiOperation({
    summary:
      'Make the company bank account, its ledger and default match this state (idempotent) – REQ-MST-002',
  })
  @Put('bank-accounts/:ref')
  bankAccount(
    @Req() req: AuthedRequest,
    @Param('ref', ParseUUIDPipe) _ref: string,
    @Body() dto: BankAccountDto,
  ) {
    return this.masters.upsertBankAccount(tenantOf(req), dto);
  }

  @ApiOperation({
    summary:
      'Make the payment terms template and company default match this state (idempotent) – REQ-MST-004',
  })
  @Put('payment-terms/:ref')
  paymentTerms(
    @Req() req: AuthedRequest,
    @Param('ref', ParseUUIDPipe) _ref: string,
    @Body() dto: PaymentTermsDto,
  ) {
    return this.masters.upsertPaymentTerms(tenantOf(req), dto);
  }

  @ApiOperation({
    summary:
      "ERPNext's existing groups, territories and units, for a one-time import – REQ-MST-005",
  })
  @Get('lists/defaults')
  listDefaults(@Req() req: AuthedRequest) {
    return this.masters.listDefaults(tenantOf(req));
  }

  @ApiOperation({
    summary: 'Make one group / territory / unit match this state (idempotent) – REQ-MST-005',
  })
  @Put('lists/:type/:ref')
  listEntry(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('ref', ParseUUIDPipe) _ref: string,
    @Body() dto: ListEntryDto,
  ) {
    return this.masters.upsertListEntry(tenantOf(req), type, dto);
  }

  @ApiOperation({
    summary:
      'Payment mode ledgers (Cash, Bank Transfer, Cheque, UPI) and sales defaults – REQ-MST-003, 005',
  })
  @Put('settings')
  settings(@Req() req: AuthedRequest, @Body() dto: SettingsDto) {
    return this.masters.applySettings(tenantOf(req), dto);
  }
}
