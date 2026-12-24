import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { OpeningCashBankDto, OpeningPayableDto, OpeningReceivableDto, OpeningStockDto } from './dto/opening.dto.js';
import { OpeningService } from './opening.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const ID = '7f9c2ba4-e88f-4a1b-9c3d-2b6f0a1d5e77';
const MADE = { id: ID, code: 'SINV-0012' };
const BILL = {
  id: ID,
  code: 'SINV-0012',
  party: 'Meera Garments',
  billNo: 'OLD-112',
  billDate: '2026-02-10',
  dueDate: '2026-03-12',
  amount: 40000,
  outstanding: 40000,
  syncStatus: 'SUCCESS',
  syncError: null,
};

@ApiTags('opening balances')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('opening')
export class OpeningController {
  constructor(private readonly opening: OpeningService) {}

  @ApiOperation({ summary: 'Unpaid bills and cash and bank balances brought over from the old books' })
  @ApiSuccess(200, 'Everything entered and not cancelled', {
    receivables: [BILL],
    payables: [{ ...BILL, code: 'PINV-0007', party: 'Ramesh Textile Mills' }],
    stock: [{ id: ID, code: 'OS-0001', item: 'Cotton cloth', warehouse: 'Surat godown', unit: 'Meter', lotNumber: '', qty: 500, rate: 100, amount: 50000, asOnDate: '2026-04-01', syncStatus: 'SUCCESS', syncError: null }],
    cashBank: [{ id: ID, code: 'OB-0001', account: 'Cash', amount: 20000, asOnDate: '2026-04-01', syncStatus: 'SUCCESS', syncError: null }],
  })
  @Get()
  list() {
    return this.opening.list();
  }

  @ApiOperation({ summary: 'Add a bill a customer has not paid yet' })
  @ApiSuccess(201, 'Saved and queued for accounting', MADE)
  @ApiValidationError()
  @ApiNotFound('Customer')
  @ApiError(409, 'Already entered, or the books are locked', 'CONFLICT_STATE')
  @Post('receivables')
  addReceivable(@Body() dto: OpeningReceivableDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.opening.addReceivable(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Add a supplier bill that is not paid yet' })
  @ApiSuccess(201, 'Saved and queued for accounting', { ...MADE, code: 'PINV-0007' })
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @ApiError(409, 'Already entered, or the books are locked', 'CONFLICT_STATE')
  @Post('payables')
  addPayable(@Body() dto: OpeningPayableDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.opening.addPayable(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Set the opening balance of cash or a bank account' })
  @ApiSuccess(201, 'Saved and queued for accounting', { ...MADE, code: 'OB-0001' })
  @ApiValidationError()
  @ApiNotFound('Bank account')
  @ApiError(409, 'That account already has one, or the books are locked', 'CONFLICT_STATE')
  @Post('cash-bank')
  addCashBank(@Body() dto: OpeningCashBankDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.opening.addCashBank(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Cancel an opening cash or bank balance' })
  @ApiSuccess(200, 'Cancelled here and queued for accounting', { id: ID })
  @ApiNotFound('Opening balance')
  @ApiError(409, 'Already cancelled, or the books are locked', 'CONFLICT_STATE')
  @HttpCode(200)
  @Post('cash-bank/:id/cancel')
  cancel(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.opening.cancelCashBank(u.id, id, requestContext(req));
  }

  @ApiOperation({ summary: 'Send a failed opening balance again' })
  @ApiSuccess(200, 'Queued again', { id: ID })
  @ApiNotFound('Opening balance')
  @ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE')
  @HttpCode(200)
  @Post('cash-bank/:id/retry-sync')
  retry(@Param('id', uuid) id: string) {
    return this.opening.retryCashBank(id);
  }

  @ApiOperation({ summary: 'Add goods the company already has' })
  @ApiSuccess(201, 'In stock now; its value is queued for accounting', { ...MADE, code: 'OS-0001' })
  @ApiValidationError()
  @ApiNotFound('Item')
  @ApiError(409, 'Already entered, or the books are locked', 'CONFLICT_STATE')
  @Post('stock')
  addStock(@Body() dto: OpeningStockDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.opening.addStock(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Cancel an opening stock line' })
  @ApiSuccess(200, 'Taken out of stock and queued for accounting', { id: ID })
  @ApiNotFound('Opening stock')
  @ApiError(409, 'Already cancelled or sold, or the books are locked', 'CONFLICT_STATE')
  @HttpCode(200)
  @Post('stock/:id/cancel')
  cancelStock(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.opening.cancelStock(u.id, id, requestContext(req));
  }

  @ApiOperation({ summary: 'Send failed opening stock again' })
  @ApiSuccess(200, 'Queued again', { id: ID })
  @ApiNotFound('Opening stock')
  @ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE')
  @HttpCode(200)
  @Post('stock/:id/retry-sync')
  retryStock(@Param('id', uuid) id: string) {
    return this.opening.retryStock(id);
  }
}
