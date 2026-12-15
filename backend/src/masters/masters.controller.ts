import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import {
  CreateBankAccountDto,
  CreatePaymentTermsDto,
  UpdateBankAccountDto,
  UpdatePaymentTermsDto,
} from './dto/masters.dto.js';
import { MastersService } from './masters.service.js';
import { ReadinessService } from './readiness.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('masters')
@ApiBearerAuth('user')
@Controller('masters')
export class MastersController {
  constructor(
    private readonly masters: MastersService,
    private readonly readiness: ReadinessService,
  ) {}

  @ApiOperation({
    summary: 'What is still missing before the first invoice (REQ-MST-001). Read-only.',
  })
  @Get('readiness')
  check(@Req() req: Request) {
    return this.readiness.check(requestContext(req));
  }

  // ---- bank accounts (REQ-MST-002)
  @ApiOperation({ summary: 'Company bank accounts, default first' })
  @Get('bank-accounts')
  listBanks() {
    return this.masters.listBankAccounts();
  }

  @ApiOperation({
    summary:
      'Add a company bank account. Creates its own ledger under "Bank Accounts" in accounting (background sync). The first one becomes the default.',
  })
  @Post('bank-accounts')
  createBank(@CurrentUser() u: AuthUser, @Body() dto: CreateBankAccountDto, @Req() req: Request) {
    return this.masters.createBankAccount(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'One bank account with its sync status' })
  @Get('bank-accounts/:id')
  getBank(@Param('id', uuid) id: string) {
    return this.masters.getBankAccount(id);
  }

  @ApiOperation({
    summary:
      'Change IFSC/branch, make default, or disable. Bank, account name and number cannot change.',
  })
  @Patch('bank-accounts/:id')
  updateBank(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateBankAccountDto,
    @Req() req: Request,
  ) {
    return this.masters.updateBankAccount(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of this bank account now' })
  @Post('bank-accounts/:id/retry-sync')
  @HttpCode(200)
  retryBank(@Param('id', uuid) id: string) {
    return this.masters.retryBankAccount(id);
  }

  // ---- payment terms (REQ-MST-004)
  @ApiOperation({ summary: 'Payment terms templates, default first' })
  @Get('payment-terms')
  listTerms() {
    return this.masters.listPaymentTerms();
  }

  @ApiOperation({
    summary:
      'Add payment terms: 100% due N days after the invoice date. Default = used for customers and suppliers.',
  })
  @Post('payment-terms')
  createTerms(@CurrentUser() u: AuthUser, @Body() dto: CreatePaymentTermsDto, @Req() req: Request) {
    return this.masters.createPaymentTerms(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'One payment terms template with its sync status' })
  @Get('payment-terms/:id')
  getTerms(@Param('id', uuid) id: string) {
    return this.masters.getPaymentTerms(id);
  }

  @ApiOperation({
    summary: 'Change credit days, make default, or disable. The name cannot change.',
  })
  @Patch('payment-terms/:id')
  updateTerms(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdatePaymentTermsDto,
    @Req() req: Request,
  ) {
    return this.masters.updatePaymentTerms(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of these payment terms now' })
  @Post('payment-terms/:id/retry-sync')
  @HttpCode(200)
  retryTerms(@Param('id', uuid) id: string) {
    return this.masters.retryPaymentTerms(id);
  }
}
