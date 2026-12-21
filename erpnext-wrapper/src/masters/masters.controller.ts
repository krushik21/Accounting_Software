import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiEngineErrors,
  ApiServiceAuth,
  ApiSuccess,
  ApiTenantErrors,
} from '../common/api-responses.js';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { tenantOf } from '../companies/companies.controller.js';
import {
  BankAccountDto,
  ListEntryDto,
  PaymentTermsDto,
  SettingsDto,
  UploadPrintFileDto,
} from './dto/masters.dto.js';
import { MastersService } from './masters.service.js';

@ApiTags('masters')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: true, description: "The Main Backend's company id" })
@ApiServiceAuth()
@ApiTenantErrors()
@Controller('masters')
export class MastersController {
  constructor(private readonly masters: MastersService) {}

  @ApiOperation({ summary: 'What accounting still lacks before the first invoice – REQ-MST-001' })
  @ApiSuccess(200, 'One line per check, ok or not', {
    items: [
      { key: 'bank_account', label: 'Company bank account', ok: true },
      {
        key: 'payment_modes',
        label: 'Payment modes linked to ledgers',
        ok: false,
        detail: 'UPI has no account',
      },
    ],
  })
  @ApiEngineErrors(false)
  @Get('readiness')
  readiness(@Req() req: AuthedRequest) {
    return this.masters.readiness(tenantOf(req));
  }

  @ApiOperation({
    summary:
      'Make the company bank account, its ledger and default match this state (idempotent) – REQ-MST-002',
  })
  @ApiSuccess(200, 'Bank ledger and Bank Account match the request', {
    erpLedger: 'HDFC Current A/c - SKT',
    erpBankAccount: 'HDFC Current A/c - HDFC Bank',
  })
  @ApiEngineErrors()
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
  @ApiSuccess(200, 'Payment terms template matches the request', { erpName: 'Net 30 Days' })
  @ApiEngineErrors()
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
  @ApiSuccess(200, 'ERPNext groups, territories and enabled units by list type', {
    CUSTOMER_GROUP: [{ name: 'Commercial' }],
    TERRITORY: [{ name: 'India' }],
    UOM: [{ name: 'Nos', wholeNumberOnly: true }],
  })
  @ApiEngineErrors(false)
  @Get('lists/defaults')
  listDefaults(@Req() req: AuthedRequest) {
    return this.masters.listDefaults(tenantOf(req));
  }

  @ApiOperation({
    summary: 'Make one group / territory / unit match this state (idempotent) – REQ-MST-005',
  })
  @ApiSuccess(200, 'The group, territory or unit matches the request', { erpName: 'Roll' })
  @ApiEngineErrors()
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
      'Payment mode ledgers, sales defaults, business rules, T&C, and print details – REQ-MST-003, 005..008',
  })
  @ApiSuccess(200, 'Settings applied', { applied: true })
  @ApiEngineErrors()
  @Put('settings')
  settings(@Req() req: AuthedRequest, @Body() dto: SettingsDto) {
    return this.masters.applySettings(tenantOf(req), dto);
  }

  @ApiOperation({
    summary: 'Upload a logo or signature image to ERPNext File store – REQ-MST-008',
  })
  @ApiSuccess(201, 'File uploaded to ERPNext', { fileUrl: '/files/company-logo.png' })
  @ApiEngineErrors()
  @Post('print-files')
  uploadPrintFile(@Req() req: AuthedRequest, @Body() dto: UploadPrintFileDto) {
    return this.masters.uploadPrintFile(tenantOf(req), dto);
  }
}
