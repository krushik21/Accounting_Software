import { Body, Controller, Get, Headers, Param, Post, Put, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiSuccess } from '../common/api-responses.js';
import { DiscardDraftDto } from '../common/discard-draft.dto.js';
import { CreditNoteDto, CustomerPaymentDto, SalesInvoiceDto } from './dto/sales.dto.js';
import { SalesService } from './sales.service.js';

@ApiTags('sales')
@ApiSecurity('service')
@ApiError(401, 'Missing or invalid service token', 'UNAUTHORIZED')
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller()
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @ApiOperation({ summary: 'Create/update Draft or Submit/Cancel a Sales Invoice (update_stock: 0) in ERPNext' })
  @ApiSuccess(200, 'Synced', {
    erpName: 'ACC-SINV-2026-00001',
    subtotal: 25000,
    cgstAmount: 625,
    sgstAmount: 625,
    igstAmount: 0,
    totalAmount: 26250,
  })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put('sales-invoices/:ref')
  syncInvoice(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: SalesInvoiceDto,
  ) {
    return this.sales.syncSalesInvoice(tenantId, dto, ref);
  }

  @ApiOperation({ summary: 'A Sales Invoice or Credit Note as ERPNext prints it (PDF, base64)' })
  @ApiSuccess(200, 'The PDF', { contentBase64: 'JVBERi0xLjQK' })
  @Get('sales-invoices/:ref/pdf')
  invoicePdf(@Headers('x-tenant-id') tenantId: string, @Query('erpName') erpName: string) {
    return this.sales.invoicePdf(tenantId, erpName);
  }

  @ApiOperation({ summary: 'Delete a Sales Invoice draft in ERPNext (posted invoices are refused)' })
  @ApiSuccess(200, 'Deleted, or already gone', { deleted: true })
  @ApiError(409, 'Already posted in accounting', 'ERPNEXT_ERROR')
  @Post('sales-invoices/:ref/discard')
  discardInvoice(@Param('ref') _ref: string, @Body() dto: DiscardDraftDto) {
    return this.sales.discardDraft(dto.erpName);
  }

  @ApiOperation({ summary: 'Delete a Credit Note draft in ERPNext (posted notes are refused)' })
  @ApiSuccess(200, 'Deleted, or already gone', { deleted: true })
  @ApiError(409, 'Already posted in accounting', 'ERPNEXT_ERROR')
  @Post('credit-notes/:ref/discard')
  discardCreditNote(@Param('ref') _ref: string, @Body() dto: DiscardDraftDto) {
    return this.sales.discardDraft(dto.erpName);
  }

  @ApiOperation({ summary: 'Create/update Draft or Submit/Cancel a Credit Note (Sales Invoice is_return: 1) in ERPNext' })
  @ApiSuccess(200, 'Synced', {
    erpName: 'ACC-SINV-2026-00002',
    subtotal: 2500,
    cgstAmount: 62.5,
    sgstAmount: 62.5,
    igstAmount: 0,
    totalAmount: 2625,
  })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put('credit-notes/:ref')
  syncCreditNote(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: CreditNoteDto,
  ) {
    return this.sales.syncCreditNote(tenantId, dto, ref);
  }

  @ApiOperation({ summary: 'Create/submit or cancel a Customer Payment Entry (Receive) in ERPNext' })
  @ApiSuccess(200, 'Synced', { erpName: 'ACC-PAY-2026-00002' })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put('customer-payments/:ref')
  syncPayment(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: CustomerPaymentDto,
  ) {
    return this.sales.syncCustomerPayment(tenantId, dto, ref);
  }
}
