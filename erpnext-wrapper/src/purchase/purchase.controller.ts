import { Body, Controller, Headers, Param, Post, Put } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiSuccess } from '../common/api-responses.js';
import { DiscardDraftDto } from '../common/discard-draft.dto.js';
import { DebitNoteDto, PurchaseInvoiceDto, SupplierPaymentDto } from './dto/purchase.dto.js';
import { PurchaseService } from './purchase.service.js';

@ApiTags('purchase')
@ApiSecurity('service')
@ApiError(401, 'Missing or invalid service token', 'UNAUTHORIZED')
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller()
export class PurchaseController {
  constructor(private readonly purchase: PurchaseService) {}

  @ApiOperation({ summary: 'Create/submit or cancel a Purchase Invoice (update_stock: 0) in ERPNext' })
  @ApiSuccess(200, 'Synced', { erpName: 'ACC-PINV-2026-00001' })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put('purchase-invoices/:ref')
  syncInvoice(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: PurchaseInvoiceDto,
  ) {
    return this.purchase.syncPurchaseInvoice(tenantId, dto, ref);
  }

  @ApiOperation({ summary: 'Delete a Purchase Invoice draft in ERPNext (posted invoices are refused)' })
  @ApiSuccess(200, 'Deleted, or already gone', { deleted: true })
  @ApiError(409, 'Already posted in accounting', 'ERPNEXT_ERROR')
  @Post('purchase-invoices/:ref/discard')
  discardInvoice(@Param('ref') _ref: string, @Body() dto: DiscardDraftDto) {
    return this.purchase.discardDraft(dto.erpName);
  }

  @ApiOperation({ summary: 'Delete a Debit Note draft in ERPNext (posted notes are refused)' })
  @ApiSuccess(200, 'Deleted, or already gone', { deleted: true })
  @ApiError(409, 'Already posted in accounting', 'ERPNEXT_ERROR')
  @Post('debit-notes/:ref/discard')
  discardDebitNote(@Param('ref') _ref: string, @Body() dto: DiscardDraftDto) {
    return this.purchase.discardDraft(dto.erpName);
  }

  @ApiOperation({ summary: 'Create/submit or cancel a Debit Note (Purchase Invoice is_return: 1) in ERPNext' })
  @ApiSuccess(200, 'Synced', { erpName: 'ACC-PINV-2026-00002' })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put('debit-notes/:ref')
  syncDebitNote(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: DebitNoteDto,
  ) {
    return this.purchase.syncDebitNote(tenantId, dto, ref);
  }

  @ApiOperation({ summary: 'Create/submit or cancel a Supplier Payment Entry in ERPNext' })
  @ApiSuccess(200, 'Synced', { erpName: 'ACC-PAY-2026-00001' })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put('supplier-payments/:ref')
  syncPayment(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: SupplierPaymentDto,
  ) {
    return this.purchase.syncSupplierPayment(tenantId, dto, ref);
  }
}
