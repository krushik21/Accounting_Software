import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  BadRequestException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import {
  CreateBankAccountDto,
  CreateListEntryDto,
  LIST_TYPES,
  type ListTypeParam,
  UpdateListEntryDto,
  UpdateSettingsDto,
  CreatePaymentTermsDto,
  UpdateBankAccountDto,
  UpdatePaymentTermsDto,
} from './dto/masters.dto.js';
import { ListsSettingsService } from './lists-settings.service.js';
import { MastersService } from './masters.service.js';
import { ReadinessService } from './readiness.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const listType = new ParseEnumPipe(Object.fromEntries(LIST_TYPES.map((t) => [t, t])), {
  exceptionFactory: () =>
    new BadRequestException(`list type must be one of ${LIST_TYPES.join(', ')}`),
});

@ApiTags('masters')
@ApiBearerAuth('user')
@Controller('masters')
export class MastersController {
  constructor(
    private readonly masters: MastersService,
    private readonly readiness: ReadinessService,
    private readonly lists: ListsSettingsService,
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
      'Edit, make default, or disable. Bank, account name and number can change only while no payment or entry uses the account.',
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

  // ---- payment modes + sales defaults (REQ-MST-003, 005)
  @ApiOperation({ summary: 'Payment mode bank accounts and sales defaults' })
  @Get('settings')
  getSettings() {
    return this.lists.getSettings();
  }

  @ApiOperation({
    summary:
      'Choose the bank account behind Bank Transfer, Cheque and UPI (default bank account if never chosen; Cash uses the cash ledger) and the default customer group and territory. Omitted fields keep their value.',
  })
  @Put('settings')
  updateSettings(@CurrentUser() u: AuthUser, @Body() dto: UpdateSettingsDto, @Req() req: Request) {
    return this.lists.updateSettings(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of the settings now' })
  @Post('settings/retry-sync')
  @HttpCode(200)
  retrySettings() {
    return this.lists.retrySettings();
  }

  // ---- lists (REQ-MST-005)
  @ApiOperation({
    summary:
      "Copy accounting's existing groups, territories and units into our lists (safe to repeat)",
  })
  @Post('lists/import-defaults')
  @HttpCode(200)
  importDefaults(@Req() req: Request) {
    return this.lists.importDefaults(requestContext(req));
  }

  @ApiOperation({
    summary:
      'Entries of one list (CUSTOMER_GROUP, SUPPLIER_GROUP, ITEM_GROUP, TERRITORY, UOM, WAREHOUSE)',
  })
  @Get('lists/:type')
  listEntries(@Param('type', listType) type: ListTypeParam) {
    return this.lists.list(type);
  }

  @ApiOperation({
    summary:
      'Add an entry. Groups, territories and units go to accounting; warehouses stay in our app (ADR-017).',
  })
  @Post('lists/:type')
  createEntry(
    @CurrentUser() u: AuthUser,
    @Param('type', listType) type: ListTypeParam,
    @Body() dto: CreateListEntryDto,
    @Req() req: Request,
  ) {
    return this.lists.create(u.id, type, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Disable or enable an entry; units: whole numbers only. The name cannot change.',
  })
  @Patch('lists/:type/:id')
  updateEntry(
    @CurrentUser() u: AuthUser,
    @Param('type', listType) type: ListTypeParam,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateListEntryDto,
    @Req() req: Request,
  ) {
    return this.lists.update(u.id, type, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of this entry now' })
  @Post('lists/:type/:id/retry-sync')
  @HttpCode(200)
  retryEntry(@Param('type', listType) type: ListTypeParam, @Param('id', uuid) id: string) {
    return this.lists.retryEntry(type, id);
  }
}
