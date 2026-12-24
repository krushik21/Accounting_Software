import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { FixPaymentDetailsDto } from '../common/dto/payment-details.dto.js';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { DocPageQuery, PartyFilterQuery } from '../common/doc-page.js';
import { CancelDocumentDto } from '../common/dto/cancel.dto.js';
import { requestContext } from '../auth/request-context.js';
import {
  EX_DN,
  EX_PAY,
  EX_PI,
  EX_PO,
  EX_PR,
  EX_PRET,
  EX_STOCK,
  EX_STOCK_LEDGER,
} from '../common/api-examples.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import {
  CreateDebitNoteDto,
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  CreatePurchaseReceiptDto,
  CreatePurchaseReturnDto,
  CreateSupplierPaymentDto,
  PurchaseOrderListQuery,
  PostInvoiceStockDto,
  PurchaseReceiptListQuery,
  StockBalanceQuery,
  StockLedgerQuery,
} from './dto/purchase.dto.js';
import { PurchaseAccountingService } from './purchase-accounting.service.js';
import { PurchaseDocsService } from './purchase-docs.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const RETRY_NOTHING = () =>
  ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE');

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly docs: PurchaseDocsService) {}

  @ApiOperation({
    summary:
      'List purchase orders; filter by supplier, status, or open = can still receive goods (app-only, ADR-017)',
  })
  @ApiSuccess(200, 'Purchase orders', [EX_PO])
  @Get()
  list(@Query() q: PurchaseOrderListQuery) {
    return this.docs.listOrders(q);
  }

  @ApiOperation({ summary: 'List purchase orders - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.docs.listPageOrders(q);
  }

  @ApiOperation({ summary: 'Get one purchase order by id' })
  @ApiSuccess(200, 'Purchase order', EX_PO)
  @ApiValidationError()
  @ApiNotFound('Purchase order')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.docs.getOrder(id);
  }

  @ApiOperation({ summary: 'Create a draft purchase order (PO-XXXX)' })
  @ApiSuccess(201, 'Draft purchase order created', EX_PO)
  @ApiValidationError()
  @ApiNotFound('Company, supplier, item, or unit')
  @ApiError(409, 'Company not ready or disabled master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePurchaseOrderDto) {
    return this.docs.createOrder(u.id, dto);
  }

  @ApiOperation({
    summary: 'Edit a draft purchase order: send the whole document again; it keeps its number. Only a draft can be edited',
  })
  @ApiSuccess(200, 'Draft purchase order saved', EX_PO)
  @ApiValidationError()
  @ApiNotFound('Purchase order')
  @ApiError(409, 'Only a draft can be edited', 'CONFLICT_STATE')
  @Put(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CreatePurchaseOrderDto) {
    return this.docs.updateOrder(u.id, id, dto);
  }

  @ApiOperation({ summary: 'Submit a draft purchase order' })
  @ApiSuccess(200, 'Purchase order submitted', { ...EX_PO, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Purchase order')
  @ApiError(409, 'Only DRAFT purchase orders can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', uuid) id: string) {
    return this.docs.submitOrder(id);
  }

  @ApiOperation({
    summary: 'Cancel a purchase order (only if nothing was received); a reason is required',
  })
  @ApiSuccess(200, 'Purchase order cancelled', { ...EX_PO, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Purchase order')
  @ApiError(409, 'Cannot cancel a purchase order with receipts', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
  ) {
    return this.docs.cancelOrder(u.id, id, dto.reason);
  }

  @ApiOperation({ summary: 'Close a partly received purchase order: nothing more can be made from it' })
  @ApiSuccess(200, 'Purchase order closed', { ...EX_PO, status: 'CLOSED' })
  @ApiNotFound('Purchase order')
  @ApiError(409, 'Only a partly received or billed order can be closed', 'CONFLICT_STATE')
  @Post(':id/close')
  @HttpCode(200)
  close(@Param('id', uuid) id: string) {
    return this.docs.closeOrder(id);
  }

  @ApiOperation({ summary: 'Open a closed purchase order again' })
  @ApiSuccess(200, 'Purchase order opened again', { ...EX_PO, status: 'PARTIALLY_RECEIVED' })
  @ApiNotFound('Purchase order')
  @ApiError(409, 'Only a closed order can be opened again', 'CONFLICT_STATE')
  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@Param('id', uuid) id: string) {
    return this.docs.reopenOrder(id);
  }

  @ApiOperation({ summary: 'Delete a draft purchase order (the number is not reused)' })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'PO-0001', status: 'DELETED' })
  @ApiNotFound('Purchase order')
  @ApiError(409, 'Not a draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.docs.deleteOrder(u.id, id);
  }
}

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('purchase-receipts')
export class PurchaseReceiptsController {
  constructor(private readonly docs: PurchaseDocsService) {}

  @ApiOperation({
    summary:
      'List purchase receipts; filter by supplier, order, or submitted only (app-only, ADR-017)',
  })
  @ApiSuccess(200, 'Purchase receipts', [EX_PR])
  @Get()
  list(@Query() q: PurchaseReceiptListQuery) {
    return this.docs.listReceipts(q);
  }

  @ApiOperation({ summary: 'List purchase receipts - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.docs.listPageReceipts(q);
  }

  @ApiOperation({ summary: 'Get one purchase receipt by id' })
  @ApiSuccess(200, 'Purchase receipt', EX_PR)
  @ApiValidationError()
  @ApiNotFound('Purchase receipt')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.docs.getReceipt(id);
  }

  @ApiOperation({ summary: 'Create a draft purchase receipt (PR-XXXX)' })
  @ApiSuccess(201, 'Draft purchase receipt created', EX_PR)
  @ApiValidationError()
  @ApiNotFound('Company, supplier, warehouse, PO, item, or unit')
  @ApiError(409, 'Company/PO not ready or disabled master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePurchaseReceiptDto) {
    return this.docs.createReceipt(u.id, dto);
  }

  @ApiOperation({
    summary: 'Edit a draft purchase receipt: send the whole document again; it keeps its number. Only a draft can be edited',
  })
  @ApiSuccess(200, 'Draft purchase receipt saved', EX_PR)
  @ApiValidationError()
  @ApiNotFound('Purchase receipt')
  @ApiError(409, 'Only a draft can be edited', 'CONFLICT_STATE')
  @Put(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CreatePurchaseReceiptDto) {
    return this.docs.updateReceipt(u.id, id, dto);
  }

  @ApiOperation({
    summary: 'Submit a draft purchase receipt (adds local stock & updates PO received qty)',
  })
  @ApiSuccess(200, 'Purchase receipt submitted', { ...EX_PR, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Purchase receipt')
  @ApiError(409, 'Only DRAFT purchase receipts can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', uuid) id: string) {
    return this.docs.submitReceipt(id);
  }

  @ApiOperation({
    summary:
      'Cancel a purchase receipt: goods leave stock again; blocked if returned, billed or already sold. A reason is required',
  })
  @ApiSuccess(200, 'Purchase receipt cancelled', { ...EX_PR, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Purchase receipt')
  @ApiError(
    409,
    'Returned, billed, already sold, or the books are locked for that date',
    'CONFLICT_STATE',
  )
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
  ) {
    return this.docs.cancelReceipt(u.id, id, dto.reason);
  }

  @ApiOperation({ summary: 'Delete a draft purchase receipt (the number is not reused)' })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'PR-0001', status: 'DELETED' })
  @ApiNotFound('Purchase receipt')
  @ApiError(409, 'Not a draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.docs.deleteReceipt(u.id, id);
  }
}

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('purchase-returns')
export class PurchaseReturnsController {
  constructor(private readonly docs: PurchaseDocsService) {}

  @ApiOperation({ summary: 'List purchase returns (goods side, app-only, ADR-017)' })
  @ApiSuccess(200, 'Purchase returns', [EX_PRET])
  @Get()
  list() {
    return this.docs.listReturns();
  }

  @ApiOperation({ summary: 'List purchase returns (goods side, app-only, ADR-017) - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.docs.listPageReturns(q);
  }

  @ApiOperation({ summary: 'Get one purchase return by id' })
  @ApiSuccess(200, 'Purchase return', EX_PRET)
  @ApiValidationError()
  @ApiNotFound('Purchase return')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.docs.getReturn(id);
  }

  @ApiOperation({ summary: 'Create a draft purchase return against a submitted purchase receipt' })
  @ApiSuccess(201, 'Draft purchase return created', EX_PRET)
  @ApiValidationError()
  @ApiNotFound('Company, purchase receipt, or receipt line')
  @ApiError(409, 'Purchase receipt not submitted', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePurchaseReturnDto) {
    return this.docs.createReturn(u.id, dto);
  }

  @ApiOperation({
    summary: 'Edit a draft purchase return: send the whole document again; it keeps its number. Only a draft can be edited',
  })
  @ApiSuccess(200, 'Draft purchase return saved', EX_PRET)
  @ApiValidationError()
  @ApiNotFound('Purchase return')
  @ApiError(409, 'Only a draft can be edited', 'CONFLICT_STATE')
  @Put(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CreatePurchaseReturnDto) {
    return this.docs.updateReturn(u.id, id, dto);
  }

  @ApiOperation({ summary: 'Submit a draft purchase return (reduces local stock)' })
  @ApiSuccess(200, 'Purchase return submitted', { ...EX_PRET, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Purchase return')
  @ApiError(409, 'Only DRAFT purchase returns can be submitted or qty exceeded', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', uuid) id: string) {
    return this.docs.submitReturn(id);
  }

  @ApiOperation({
    summary: 'Cancel a purchase return: goods come back into stock. A reason is required',
  })
  @ApiSuccess(200, 'Purchase return cancelled', { ...EX_PRET, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Purchase return')
  @ApiError(409, 'The books are locked for that date', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
  ) {
    return this.docs.cancelReturn(u.id, id, dto.reason);
  }

  @ApiOperation({ summary: 'Delete a draft purchase return (the number is not reused)' })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'PRET-0001', status: 'DELETED' })
  @ApiNotFound('Purchase return')
  @ApiError(409, 'Not a draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.docs.deleteReturn(u.id, id);
  }
}

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('stock')
export class StockController {
  constructor(private readonly docs: PurchaseDocsService) {}

  @ApiOperation({ summary: 'Get local stock balance per item, warehouse, UOM, and lot (ADR-017)' })
  @ApiSuccess(200, 'Stock balances', [EX_STOCK])
  @ApiValidationError()
  @Get('balance')
  balance(@Query() q: StockBalanceQuery) {
    return this.docs.stockBalance(q);
  }

  @ApiOperation({
    summary:
      'Stock movements (newest first): receipts, deliveries, returns and their cancellations',
  })
  @ApiSuccess(200, 'Stock ledger entries', [EX_STOCK_LEDGER])
  @ApiValidationError()
  @Get('ledger')
  ledger(@Query() q: StockLedgerQuery) {
    return this.docs.stockLedger(q);
  }
}

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('purchase-invoices')
export class PurchaseInvoicesController {
  constructor(private readonly acc: PurchaseAccountingService) {}

  @ApiOperation({ summary: 'List purchase invoices' })
  @ApiSuccess(200, 'Purchase invoices', [EX_PI])
  @Get()
  list(@Query() q: PartyFilterQuery) {
    return this.acc.listInvoices(q.partyId);
  }

  @ApiOperation({ summary: 'List purchase invoices - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.acc.listPageInvoices(q);
  }

  @ApiOperation({
    summary:
      'Older bills with goods but no receipt and no stock entry: they never added their goods to stock',
  })
  @ApiSuccess(200, 'Bills that need their stock recorded', [])
  @Get('without-stock')
  withoutStock() {
    return this.acc.listBillsWithoutStock();
  }

  @ApiOperation({
    summary: 'Record the goods of an older bill in stock now, in the chosen warehouse (once)',
  })
  @ApiSuccess(200, 'Purchase invoice', EX_PI)
  @ApiValidationError()
  @ApiNotFound('Purchase invoice')
  @ApiError(409, 'Not submitted, or its stock was already recorded', 'CONFLICT_STATE')
  @Post(':id/add-stock')
  @HttpCode(200)
  addStock(@Param('id', uuid) id: string, @Body() dto: PostInvoiceStockDto) {
    return this.acc.addStockToBill(id, dto.warehouseId);
  }

  @ApiOperation({ summary: 'Get one purchase invoice by id' })
  @ApiSuccess(200, 'Purchase invoice', EX_PI)
  @ApiValidationError()
  @ApiNotFound('Purchase invoice')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.acc.getInvoice(id);
  }

  @ApiOperation({
    summary: 'Create a draft purchase invoice (creates Draft in ERPNext & returns GST/TDS totals)',
  })
  @ApiSuccess(201, 'Draft purchase invoice created', EX_PI)
  @ApiValidationError()
  @ApiNotFound('Company, supplier, item, or unit')
  @ApiError(409, 'Duplicate supplier billNo or disabled master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePurchaseInvoiceDto, @Req() req: Request) {
    return this.acc.createInvoice(u.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Submit a draft purchase invoice (marks supplier/items used & syncs to ERPNext)',
  })
  @ApiSuccess(200, 'Submitted; sync queued', { ...EX_PI, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Purchase invoice')
  @ApiError(409, 'Only DRAFT purchase invoices can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.submitInvoice(u.id, id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Cancel a submitted invoice directly: only on the day it was made, with no payment or debit note against it, and the books open. A reason is required',
  })
  @ApiSuccess(200, 'Cancelled; sync queued', { ...EX_PI, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Purchase invoice')
  @ApiError(409, 'Not same-day, paid, has a debit note, or the books are locked', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
    @Req() req: Request,
  ) {
    return this.acc.cancelInvoice(u.id, id, dto.reason, requestContext(req));
  }

  @ApiOperation({
    summary: 'Delete a draft purchase invoice (its draft in accounting is removed too; the number is not reused)',
  })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'PINV-0002', status: 'DELETED' })
  @ApiNotFound('Purchase invoice')
  @ApiError(409, 'Not a draft, or accounting could not delete its draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.deleteInvoice(u.id, id, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed purchase invoice sync' })
  @ApiSuccess(200, 'Retry queued', EX_PI)
  @ApiValidationError()
  @ApiNotFound('Purchase invoice')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.acc.retryInvoiceSync(id);
  }
}

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('debit-notes')
export class DebitNotesController {
  constructor(private readonly acc: PurchaseAccountingService) {}

  @ApiOperation({ summary: 'List debit notes' })
  @ApiSuccess(200, 'Debit notes', [EX_DN])
  @Get()
  list() {
    return this.acc.listDebitNotes();
  }

  @ApiOperation({ summary: 'List debit notes - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.acc.listPageDebitNotes(q);
  }

  @ApiOperation({ summary: 'Get one debit note by id' })
  @ApiSuccess(200, 'Debit note', EX_DN)
  @ApiValidationError()
  @ApiNotFound('Debit note')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.acc.getDebitNote(id);
  }

  @ApiOperation({
    summary: 'Create a draft debit note against a submitted purchase invoice (Draft in ERPNext)',
  })
  @ApiSuccess(201, 'Draft debit note created', EX_DN)
  @ApiValidationError()
  @ApiNotFound('Company, purchase invoice, or line')
  @ApiError(409, 'Purchase invoice not submitted', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateDebitNoteDto, @Req() req: Request) {
    return this.acc.createDebitNote(u.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Submit a draft debit note (reduces invoice outstanding & syncs to ERPNext)',
  })
  @ApiSuccess(200, 'Submitted; sync queued', { ...EX_DN, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Debit note')
  @ApiError(409, 'Only DRAFT debit notes can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.submitDebitNote(u.id, id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Cancel a submitted or draft debit note: the invoice balance and note quantity come back. A reason is required',
  })
  @ApiSuccess(200, 'Cancelled; sync queued', { ...EX_DN, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Debit note')
  @ApiError(409, 'The books are locked for that date', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
    @Req() req: Request,
  ) {
    return this.acc.cancelNote(u.id, id, dto.reason, requestContext(req));
  }

  @ApiOperation({
    summary: 'Delete a draft debit note (its draft in accounting is removed too; the number is not reused)',
  })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'DN-0001', status: 'DELETED' })
  @ApiNotFound('Debit note')
  @ApiError(409, 'Not a draft, or accounting could not delete its draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.deleteDebitNote(u.id, id, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed debit note sync' })
  @ApiSuccess(200, 'Retry queued', EX_DN)
  @ApiValidationError()
  @ApiNotFound('Debit note')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.acc.retryDebitNoteSync(id);
  }
}

@ApiTags('purchase')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('supplier-payments')
export class SupplierPaymentsController {
  constructor(private readonly acc: PurchaseAccountingService) {}

  @ApiOperation({ summary: 'List supplier payments' })
  @ApiSuccess(200, 'Supplier payments', [EX_PAY])
  @Get()
  list() {
    return this.acc.listPayments();
  }

  @ApiOperation({ summary: 'List supplier payments - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.acc.listPagePayments(q);
  }

  @ApiOperation({ summary: 'Get one supplier payment by id' })
  @ApiSuccess(200, 'Supplier payment', EX_PAY)
  @ApiValidationError()
  @ApiNotFound('Supplier payment')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.acc.getPayment(id);
  }

  @ApiOperation({
    summary: 'Create a draft supplier payment allocated to submitted purchase invoices',
  })
  @ApiSuccess(201, 'Draft supplier payment created', EX_PAY)
  @ApiValidationError()
  @ApiNotFound('Company, supplier, bank account, or invoice')
  @ApiError(409, 'Invalid invoice status or disabled reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSupplierPaymentDto) {
    return this.acc.createPayment(u.id, dto);
  }

  @ApiOperation({
    summary: 'Submit a draft supplier payment (updates paid/outstanding & syncs Payment Entry)',
  })
  @ApiSuccess(200, 'Submitted; sync queued', { ...EX_PAY, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Supplier payment')
  @ApiError(409, 'Only DRAFT payments can be submitted or outstanding exceeded', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.submitPayment(u.id, id, requestContext(req));
  }

  @ApiOperation({
    summary: 'Cancel a supplier payment: the invoices become unpaid again. A reason is required',
  })
  @ApiSuccess(200, 'Cancelled; sync queued', { ...EX_PAY, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Supplier payment')
  @ApiError(
    409,
    'TDS may already be deposited (ask your CA), or the books are locked',
    'CONFLICT_STATE',
  )
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
    @Req() req: Request,
  ) {
    return this.acc.cancelPayment(u.id, id, dto.reason, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed supplier payment sync' })
  @ApiSuccess(200, 'Retry queued', EX_PAY)
  @ApiValidationError()
  @ApiNotFound('Supplier payment')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.acc.retryPaymentSync(id);
  }

  @ApiOperation({
    summary:
      'Correct the mode, bank account or reference of a payment that accounting did not accept, and send it again',
  })
  @ApiSuccess(200, 'The corrected payment, queued to send again', {})
  @ApiValidationError()
  @ApiNotFound('Supplier payment')
  @ApiError(409, 'It is not a submitted payment with a failed sync', 'CONFLICT_STATE')
  @Put(':id/details')
  fixDetails(@Param('id', uuid) id: string, @Body() dto: FixPaymentDetailsDto) {
    return this.acc.fixPaymentDetails(id, dto);
  }
}
