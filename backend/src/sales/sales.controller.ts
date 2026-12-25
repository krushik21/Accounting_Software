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
  Res,
} from '@nestjs/common';
import { FixPaymentDetailsDto } from '../common/dto/payment-details.dto.js';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { DocPageQuery, PartyFilterQuery } from '../common/doc-page.js';
import { CancelDocumentDto } from '../common/dto/cancel.dto.js';
import { requestContext } from '../auth/request-context.js';
import { EX_CN, EX_DLN, EX_REC, EX_SINV, EX_SO, EX_SRET } from '../common/api-examples.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import {
  CreateCreditNoteDto,
  CreateCustomerPaymentDto,
  CreateDeliveryNoteDto,
  CreateSalesInvoiceDto,
  CreateSalesOrderDto,
  CreateSalesReturnDto,
  PostInvoiceStockDto,
} from './dto/sales.dto.js';
import { SalesAccountingService } from './sales-accounting.service.js';
import { SalesDocsService } from './sales-docs.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const RETRY_NOTHING = () =>
  ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE');

@ApiTags('sales')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('sales-orders')
export class SalesOrdersController {
  constructor(private readonly docs: SalesDocsService) {}

  @ApiOperation({ summary: 'List sales orders (app-only, ADR-017)' })
  @ApiSuccess(200, 'Sales orders', [EX_SO])
  @Get()
  list(@Query() q: PartyFilterQuery) {
    return this.docs.listOrders(q.partyId);
  }

  @ApiOperation({ summary: 'List sales orders (app-only, ADR-017) - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.docs.listPageOrders(q);
  }

  @ApiOperation({ summary: 'Get one sales order by id' })
  @ApiSuccess(200, 'Sales order', EX_SO)
  @ApiValidationError()
  @ApiNotFound('Sales order')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.docs.getOrder(id);
  }

  @ApiOperation({ summary: 'Create a draft sales order (SO-XXXX)' })
  @ApiSuccess(201, 'Draft sales order created', EX_SO)
  @ApiValidationError()
  @ApiNotFound('Company, customer, item, or unit')
  @ApiError(409, 'Company not ready or disabled master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSalesOrderDto) {
    return this.docs.createOrder(u.id, dto);
  }

  @ApiOperation({
    summary: 'Edit a draft sales order: send the whole document again; it keeps its number. Only a draft can be edited',
  })
  @ApiSuccess(200, 'Draft sales order saved', EX_SO)
  @ApiValidationError()
  @ApiNotFound('Sales order')
  @ApiError(409, 'Only a draft can be edited', 'CONFLICT_STATE')
  @Put(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CreateSalesOrderDto) {
    return this.docs.updateOrder(u.id, id, dto);
  }

  @ApiOperation({ summary: 'Submit a draft sales order' })
  @ApiSuccess(200, 'Sales order submitted', { ...EX_SO, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Sales order')
  @ApiError(409, 'Only DRAFT sales orders can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', uuid) id: string) {
    return this.docs.submitOrder(id);
  }

  @ApiOperation({ summary: 'Cancel a sales order (if no deliveries exist)' })
  @ApiSuccess(200, 'Sales order cancelled', { ...EX_SO, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Sales order')
  @ApiError(409, 'Cannot cancel a sales order with deliveries', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
  ) {
    return this.docs.cancelOrder(u.id, id, dto.reason);
  }

  @ApiOperation({ summary: 'Close a partly delivered sales order: nothing more can be made from it' })
  @ApiSuccess(200, 'Sales order closed', { ...EX_SO, status: 'CLOSED' })
  @ApiNotFound('Sales order')
  @ApiError(409, 'Only a partly delivered or billed order can be closed', 'CONFLICT_STATE')
  @Post(':id/close')
  @HttpCode(200)
  close(@Param('id', uuid) id: string) {
    return this.docs.closeOrder(id);
  }

  @ApiOperation({ summary: 'Open a closed sales order again' })
  @ApiSuccess(200, 'Sales order opened again', { ...EX_SO, status: 'PARTIALLY_DELIVERED' })
  @ApiNotFound('Sales order')
  @ApiError(409, 'Only a closed order can be opened again', 'CONFLICT_STATE')
  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@Param('id', uuid) id: string) {
    return this.docs.reopenOrder(id);
  }

  @ApiOperation({ summary: 'Delete a draft sales order (the number is not reused)' })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'SO-0001', status: 'DELETED' })
  @ApiNotFound('Sales order')
  @ApiError(409, 'Not a draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.docs.deleteOrder(u.id, id);
  }
}

@ApiTags('sales')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('delivery-notes')
export class DeliveryNotesController {
  constructor(private readonly docs: SalesDocsService) {}

  @ApiOperation({ summary: 'List delivery notes (app-only, ADR-017)' })
  @ApiSuccess(200, 'Delivery notes', [EX_DLN])
  @Get()
  list(@Query() q: PartyFilterQuery) {
    return this.docs.listDeliveries(q.partyId);
  }

  @ApiOperation({ summary: 'List delivery notes (app-only, ADR-017) - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.docs.listPageDeliveries(q);
  }

  @ApiOperation({ summary: 'Get one delivery note by id' })
  @ApiSuccess(200, 'Delivery note', EX_DLN)
  @ApiValidationError()
  @ApiNotFound('Delivery note')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.docs.getDelivery(id);
  }

  @ApiOperation({ summary: 'Create a draft delivery note (DLN-XXXX)' })
  @ApiSuccess(201, 'Draft delivery note created', EX_DLN)
  @ApiValidationError()
  @ApiNotFound('Company, customer, warehouse, SO, item, or unit')
  @ApiError(409, 'Company/SO not ready, disabled master reference, or not enough stock', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateDeliveryNoteDto) {
    return this.docs.createDelivery(u.id, dto);
  }

  @ApiOperation({
    summary: 'Edit a draft delivery note: send the whole document again; it keeps its number. Only a draft can be edited',
  })
  @ApiSuccess(200, 'Draft delivery note saved', EX_DLN)
  @ApiValidationError()
  @ApiNotFound('Delivery note')
  @ApiError(409, 'Only a draft can be edited', 'CONFLICT_STATE')
  @Put(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CreateDeliveryNoteDto) {
    return this.docs.updateDelivery(u.id, id, dto);
  }

  @ApiOperation({
    summary: 'Submit a draft delivery note (deducts local stock & updates SO delivered qty)',
  })
  @ApiSuccess(200, 'Delivery note submitted', { ...EX_DLN, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Delivery note')
  @ApiError(
    409,
    'Only DRAFT delivery notes can be submitted or not enough stock',
    'CONFLICT_STATE',
  )
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', uuid) id: string) {
    return this.docs.submitDelivery(id);
  }

  @ApiOperation({
    summary:
      'Cancel a delivery note: goods come back into stock; blocked if returned or invoiced. A reason is required',
  })
  @ApiSuccess(200, 'Delivery note cancelled', { ...EX_DLN, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Delivery note')
  @ApiError(409, 'Returned, invoiced, or the books are locked for that date', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
  ) {
    return this.docs.cancelDelivery(u.id, id, dto.reason);
  }

  @ApiOperation({ summary: 'Delete a draft delivery note (the number is not reused)' })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'DLN-0001', status: 'DELETED' })
  @ApiNotFound('Delivery note')
  @ApiError(409, 'Not a draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.docs.deleteDelivery(u.id, id);
  }
}

@ApiTags('sales')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('sales-returns')
export class SalesReturnsController {
  constructor(private readonly docs: SalesDocsService) {}

  @ApiOperation({ summary: 'List sales returns (goods side, app-only, ADR-017)' })
  @ApiSuccess(200, 'Sales returns', [EX_SRET])
  @Get()
  list() {
    return this.docs.listReturns();
  }

  @ApiOperation({ summary: 'List sales returns (goods side, app-only, ADR-017) - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.docs.listPageReturns(q);
  }

  @ApiOperation({ summary: 'Get one sales return by id' })
  @ApiSuccess(200, 'Sales return', EX_SRET)
  @ApiValidationError()
  @ApiNotFound('Sales return')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.docs.getReturn(id);
  }

  @ApiOperation({ summary: 'Create a draft sales return against a submitted delivery note' })
  @ApiSuccess(201, 'Draft sales return created', EX_SRET)
  @ApiValidationError()
  @ApiNotFound('Company, delivery note, or delivery line')
  @ApiError(409, 'Delivery note not submitted', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSalesReturnDto) {
    return this.docs.createReturn(u.id, dto);
  }

  @ApiOperation({
    summary: 'Edit a draft sales return: send the whole document again; it keeps its number. Only a draft can be edited',
  })
  @ApiSuccess(200, 'Draft sales return saved', EX_SRET)
  @ApiValidationError()
  @ApiNotFound('Sales return')
  @ApiError(409, 'Only a draft can be edited', 'CONFLICT_STATE')
  @Put(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CreateSalesReturnDto) {
    return this.docs.updateReturn(u.id, id, dto);
  }

  @ApiOperation({ summary: 'Submit a draft sales return (adds local stock back)' })
  @ApiSuccess(200, 'Sales return submitted', { ...EX_SRET, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Sales return')
  @ApiError(409, 'Only DRAFT sales returns can be submitted or qty exceeded', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', uuid) id: string) {
    return this.docs.submitReturn(id);
  }

  @ApiOperation({
    summary: 'Cancel a sales return: the goods leave stock again. A reason is required',
  })
  @ApiSuccess(200, 'Sales return cancelled', { ...EX_SRET, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Sales return')
  @ApiError(
    409,
    'Goods no longer in stock, or the books are locked for that date',
    'CONFLICT_STATE',
  )
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelDocumentDto,
  ) {
    return this.docs.cancelReturn(u.id, id, dto.reason);
  }

  @ApiOperation({ summary: 'Delete a draft sales return (the number is not reused)' })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'SRET-0001', status: 'DELETED' })
  @ApiNotFound('Sales return')
  @ApiError(409, 'Not a draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.docs.deleteReturn(u.id, id);
  }
}

@ApiTags('sales')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('sales-invoices')
export class SalesInvoicesController {
  constructor(private readonly acc: SalesAccountingService) {}

  @ApiOperation({ summary: 'List sales invoices' })
  @ApiSuccess(200, 'Sales invoices', [EX_SINV])
  @Get()
  list(@Query() q: PartyFilterQuery) {
    return this.acc.listInvoices(q.partyId);
  }

  @ApiOperation({ summary: 'List sales invoices - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.acc.listPageInvoices(q);
  }

  @ApiOperation({
    summary:
      'Older invoices with goods but no delivery note and no stock entry: they never took their goods out of stock',
  })
  @ApiSuccess(200, 'Invoices that need their stock recorded', [])
  @Get('without-stock')
  withoutStock() {
    return this.acc.listInvoicesWithoutStock();
  }

  @ApiOperation({
    summary: 'Take the goods of an older invoice out of stock now, from the chosen warehouse (once)',
  })
  @ApiSuccess(200, 'Sales invoice', EX_SINV)
  @ApiValidationError()
  @ApiNotFound('Sales invoice')
  @ApiError(409, 'Not submitted, its stock was already recorded, or not enough stock', 'CONFLICT_STATE')
  @Post(':id/take-stock')
  @HttpCode(200)
  takeStock(@Param('id', uuid) id: string, @Body() dto: PostInvoiceStockDto) {
    return this.acc.takeStockForInvoice(id, dto.warehouseId);
  }

  @ApiOperation({ summary: 'Get one sales invoice by id' })
  @ApiSuccess(200, 'Sales invoice', EX_SINV)
  @ApiValidationError()
  @ApiNotFound('Sales invoice')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.acc.getInvoice(id);
  }

  @ApiOperation({ summary: 'The invoice as a printable PDF' })
  @ApiSuccess(200, 'The reply is the .pdf file itself, not this envelope', 'the file')
  @ApiNotFound('invoice')
  @ApiError(409, 'Not submitted, or not in accounting yet', 'CONFLICT_STATE')
  @Get(':id/pdf')
  async pdf(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { fileName, pdf } = await this.acc.printPdf('invoice', u.id, id, requestContext(req));
    res
      .setHeader('content-type', 'application/pdf')
      .setHeader('content-disposition', `inline; filename="${fileName}"`)
      .send(pdf);
  }

  @ApiOperation({
    summary: 'Create a draft sales invoice (creates Draft in ERPNext & checks credit limit)',
  })
  @ApiSuccess(201, 'Draft sales invoice created', EX_SINV)
  @ApiValidationError()
  @ApiNotFound('Company, customer, item, or unit')
  @ApiError(409, 'Credit limit exceeded or disabled master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSalesInvoiceDto, @Req() req: Request) {
    return this.acc.createInvoice(u.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Submit a draft sales invoice (marks customer/items used & submits in ERPNext)',
  })
  @ApiSuccess(200, 'Submitted; sync queued', { ...EX_SINV, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Sales invoice')
  @ApiError(409, 'Only DRAFT sales invoices can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.submitInvoice(u.id, id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Cancel a submitted invoice directly: only on the day it was made, with no payment or credit note against it, and the books open. A reason is required',
  })
  @ApiSuccess(200, 'Cancelled; sync queued', { ...EX_SINV, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Sales invoice')
  @ApiError(409, 'Not same-day, paid, has a credit note, or the books are locked', 'CONFLICT_STATE')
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
    summary: 'Delete a draft sales invoice (its draft in accounting is removed too; the number is not reused)',
  })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'SINV-0002', status: 'DELETED' })
  @ApiNotFound('Sales invoice')
  @ApiError(409, 'Not a draft, or accounting could not delete its draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.deleteInvoice(u.id, id, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sales invoice sync' })
  @ApiSuccess(200, 'Retry queued', EX_SINV)
  @ApiValidationError()
  @ApiNotFound('Sales invoice')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.acc.retryInvoiceSync(id);
  }
}

@ApiTags('sales')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('credit-notes')
export class CreditNotesController {
  constructor(private readonly acc: SalesAccountingService) {}

  @ApiOperation({ summary: 'List credit notes' })
  @ApiSuccess(200, 'Credit notes', [EX_CN])
  @Get()
  list() {
    return this.acc.listCreditNotes();
  }

  @ApiOperation({ summary: 'List credit notes - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.acc.listPageCreditNotes(q);
  }

  @ApiOperation({ summary: 'Get one credit note by id' })
  @ApiSuccess(200, 'Credit note', EX_CN)
  @ApiValidationError()
  @ApiNotFound('Credit note')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.acc.getCreditNote(id);
  }

  @ApiOperation({ summary: 'The credit note as a printable PDF' })
  @ApiSuccess(200, 'The reply is the .pdf file itself, not this envelope', 'the file')
  @ApiNotFound('credit note')
  @ApiError(409, 'Not submitted, or not in accounting yet', 'CONFLICT_STATE')
  @Get(':id/pdf')
  async pdf(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { fileName, pdf } = await this.acc.printPdf('credit note', u.id, id, requestContext(req));
    res
      .setHeader('content-type', 'application/pdf')
      .setHeader('content-disposition', `inline; filename="${fileName}"`)
      .send(pdf);
  }

  @ApiOperation({
    summary: 'Create a draft credit note against a submitted sales invoice (Draft in ERPNext)',
  })
  @ApiSuccess(201, 'Draft credit note created', EX_CN)
  @ApiValidationError()
  @ApiNotFound('Company, sales invoice, or line')
  @ApiError(409, 'Sales invoice not submitted', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateCreditNoteDto, @Req() req: Request) {
    return this.acc.createCreditNote(u.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Submit a draft credit note (reduces invoice outstanding & submits in ERPNext)',
  })
  @ApiSuccess(200, 'Submitted; sync queued', { ...EX_CN, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Credit note')
  @ApiError(409, 'Only DRAFT credit notes can be submitted', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.submitCreditNote(u.id, id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Cancel a submitted or draft credit note: the invoice balance and note quantity come back. A reason is required',
  })
  @ApiSuccess(200, 'Cancelled; sync queued', { ...EX_CN, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Credit note')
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
    summary: 'Delete a draft credit note (its draft in accounting is removed too; the number is not reused)',
  })
  @ApiSuccess(200, 'Deleted: kept as DELETED and hidden from the list', { id: '00000000-0000-4000-8000-000000000001', code: 'CN-0001', status: 'DELETED' })
  @ApiNotFound('Credit note')
  @ApiError(409, 'Not a draft, or accounting could not delete its draft', 'CONFLICT_STATE')
  @Delete(':id')
  delete(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.deleteCreditNote(u.id, id, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed credit note sync' })
  @ApiSuccess(200, 'Retry queued', EX_CN)
  @ApiValidationError()
  @ApiNotFound('Credit note')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.acc.retryCreditNoteSync(id);
  }
}

@ApiTags('sales')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('customer-payments')
export class CustomerPaymentsController {
  constructor(private readonly acc: SalesAccountingService) {}

  @ApiOperation({ summary: 'List customer payments' })
  @ApiSuccess(200, 'Customer payments', [EX_REC])
  @Get()
  list() {
    return this.acc.listPayments();
  }

  @ApiOperation({ summary: 'List customer payments - one page, with search and status filter' })
  @ApiSuccess(200, 'A page of documents', { docs: [], total: 0, page: 1, pageSize: 20 })
  @Get('page')
  listPageOf(@Query() q: DocPageQuery) {
    return this.acc.listPagePayments(q);
  }

  @ApiOperation({ summary: 'Get one customer payment by id' })
  @ApiSuccess(200, 'Customer payment', EX_REC)
  @ApiValidationError()
  @ApiNotFound('Customer payment')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.acc.getPayment(id);
  }

  @ApiOperation({
    summary: 'Create a draft customer payment allocated to submitted sales invoices',
  })
  @ApiSuccess(201, 'Draft customer payment created', EX_REC)
  @ApiValidationError()
  @ApiNotFound('Company, customer, bank account, or invoice')
  @ApiError(409, 'Invalid invoice status or disabled reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateCustomerPaymentDto) {
    return this.acc.createPayment(u.id, dto);
  }

  @ApiOperation({
    summary:
      'Submit a draft customer payment (updates paid/outstanding & syncs Payment Entry Receive)',
  })
  @ApiSuccess(200, 'Submitted; sync queued', { ...EX_REC, status: 'SUBMITTED' })
  @ApiValidationError()
  @ApiNotFound('Customer payment')
  @ApiError(409, 'Only DRAFT payments can be submitted or outstanding exceeded', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.acc.submitPayment(u.id, id, requestContext(req));
  }

  @ApiOperation({
    summary: 'Cancel a customer receipt: the invoices become unpaid again. A reason is required',
  })
  @ApiSuccess(200, 'Cancelled; sync queued', { ...EX_REC, status: 'CANCELLED' })
  @ApiValidationError()
  @ApiNotFound('Customer receipt')
  @ApiError(409, 'The books are locked for that date', 'CONFLICT_STATE')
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

  @ApiOperation({ summary: 'Retry a failed customer payment sync' })
  @ApiSuccess(200, 'Retry queued', EX_REC)
  @ApiValidationError()
  @ApiNotFound('Customer payment')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.acc.retryPaymentSync(id);
  }

  @ApiOperation({
    summary:
      'Correct the mode, bank account or reference of a receipt that accounting did not accept, and send it again',
  })
  @ApiSuccess(200, 'The corrected receipt, queued to send again', {})
  @ApiValidationError()
  @ApiNotFound('Customer payment')
  @ApiError(409, 'It is not a submitted receipt with a failed sync', 'CONFLICT_STATE')
  @Put(':id/details')
  fixDetails(@Param('id', uuid) id: string, @Body() dto: FixPaymentDetailsDto) {
    return this.acc.fixPaymentDetails(id, dto);
  }
}
