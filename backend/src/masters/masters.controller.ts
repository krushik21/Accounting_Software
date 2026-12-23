import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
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
import { ListsSettingsService, type UploadedImageFile } from './lists-settings.service.js';
import { MastersService } from './masters.service.js';
import { ReadinessService } from './readiness.service.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import {
  EX_BANK,
  EX_LIST_ENTRY,
  EX_READINESS,
  EX_SETTINGS,
  EX_TERMS,
} from '../common/api-examples.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const printImageKind = new ParseEnumPipe({ logo: 'logo', signature: 'signature' }, {
  exceptionFactory: () => new BadRequestException('kind must be logo or signature'),
});
const listType = new ParseEnumPipe(Object.fromEntries(LIST_TYPES.map((t) => [t, t])), {
  exceptionFactory: () =>
    new BadRequestException(`list type must be one of ${LIST_TYPES.join(', ')}`),
});

@ApiTags('masters')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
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
  @ApiSuccess(
    200,
    'Each item needed before the first invoice, with ok and what is missing',
    EX_READINESS,
  )
  @ApiNotFound('Company (none set up yet)')
  @ApiError(
    502,
    'The accounting service could not be reached or answered with an error',
    'ACCOUNTING_ENGINE_ERROR',
  )
  @ApiError(504, 'The accounting service did not answer in time', 'TIMEOUT')
  @Get('readiness')
  check(@Req() req: Request) {
    return this.readiness.check(requestContext(req));
  }

  // ---- bank accounts (REQ-MST-002)
  @ApiOperation({ summary: 'Company bank accounts, default first' })
  @ApiSuccess(200, 'Company bank accounts, default first', [EX_BANK])
  @Get('bank-accounts')
  listBanks() {
    return this.masters.listBankAccounts();
  }

  @ApiOperation({
    summary:
      'Add a company bank account. Creates its own ledger under "Bank Accounts" in accounting (background sync). The first one becomes the default.',
  })
  @ApiSuccess(
    201,
    'Saved; sent to accounting in the background (syncStatus PENDING). The first account is the default.',
    { ...EX_BANK, syncStatus: 'PENDING', erpLedger: null, erpBankAccount: null },
  )
  @ApiError(
    400,
    'A field is not valid (e.g. IFSC format, account number 6–20 digits)',
    'VALIDATION_FAILED',
    'Invalid ifsc',
  )
  @ApiError(
    409,
    'An account with this number or name exists already',
    'DUPLICATE',
    'A bank account with this account number or account name already exists',
  )
  @ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  )
  @Post('bank-accounts')
  createBank(@CurrentUser() u: AuthUser, @Body() dto: CreateBankAccountDto, @Req() req: Request) {
    return this.masters.createBankAccount(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'One bank account with its sync status' })
  @ApiSuccess(200, 'The bank account with its sync status and ERPNext names', EX_BANK)
  @ApiValidationError()
  @ApiNotFound('Bank account')
  @Get('bank-accounts/:id')
  getBank(@Param('id', uuid) id: string) {
    return this.masters.getBankAccount(id);
  }

  @ApiOperation({
    summary:
      'Edit, make default, or disable. Bank, account name and number can change only while no payment or entry uses the account.',
  })
  @ApiSuccess(200, 'Saved; sent to accounting in the background', {
    ...EX_BANK,
    syncStatus: 'PENDING',
  })
  @ApiValidationError()
  @ApiNotFound('Bank account')
  @ApiError(
    409,
    'Default cannot be disabled or un-defaulted; account used in payment modes; name fields or number locked because the account is used; duplicate number or name',
    'CONFLICT_STATE',
    'The default bank account cannot be disabled: make another account the default first',
  )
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
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_BANK, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Bank account')
  @ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE')
  @Post('bank-accounts/:id/retry-sync')
  @HttpCode(200)
  retryBank(@Param('id', uuid) id: string) {
    return this.masters.retryBankAccount(id);
  }

  // ---- payment terms (REQ-MST-004)
  @ApiOperation({ summary: 'Payment terms templates, default first' })
  @ApiSuccess(200, 'Payment terms templates, default first', [EX_TERMS])
  @Get('payment-terms')
  listTerms() {
    return this.masters.listPaymentTerms();
  }

  @ApiOperation({
    summary:
      'Add payment terms: 100% due N days after the invoice date. Default = used for customers and suppliers.',
  })
  @ApiSuccess(201, 'Saved; sent to accounting in the background', {
    ...EX_TERMS,
    syncStatus: 'PENDING',
    erpName: null,
  })
  @ApiError(400, 'A field is not valid (credit days 0–365)', 'VALIDATION_FAILED')
  @ApiError(
    409,
    'Payment terms with this name exist already',
    'DUPLICATE',
    'Payment terms with this name already exist',
  )
  @ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  )
  @Post('payment-terms')
  createTerms(@CurrentUser() u: AuthUser, @Body() dto: CreatePaymentTermsDto, @Req() req: Request) {
    return this.masters.createPaymentTerms(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'One payment terms template with its sync status' })
  @ApiSuccess(200, 'The payment terms with sync status', EX_TERMS)
  @ApiValidationError()
  @ApiNotFound('Payment terms')
  @Get('payment-terms/:id')
  getTerms(@Param('id', uuid) id: string) {
    return this.masters.getPaymentTerms(id);
  }

  @ApiOperation({
    summary: 'Change credit days, make default, or disable. The name cannot change.',
  })
  @ApiSuccess(200, 'Saved; sent to accounting in the background', {
    ...EX_TERMS,
    creditDays: 45,
    syncStatus: 'PENDING',
  })
  @ApiValidationError()
  @ApiNotFound('Payment terms')
  @ApiError(
    409,
    'The default cannot be disabled; disabled terms cannot be the default',
    'CONFLICT_STATE',
  )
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
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_TERMS, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Payment terms')
  @ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE')
  @Post('payment-terms/:id/retry-sync')
  @HttpCode(200)
  retryTerms(@Param('id', uuid) id: string) {
    return this.masters.retryPaymentTerms(id);
  }

  // ---- payment modes, sales defaults, business rules, T&C, print details (REQ-MST-003, 005..008)
  @ApiOperation({ summary: 'Payment mode bank accounts, sales defaults, business rules, T&C, and print details' })
  @ApiSuccess(
    200,
    'Company settings (syncStatus NOT_SET until first saved)',
    EX_SETTINGS,
  )
  @ApiNotFound('Company (none set up yet)')
  @Get('settings')
  getSettings() {
    return this.lists.getSettings();
  }

  @ApiOperation({
    summary:
      'Update payment modes, sales defaults, business rules (REQ-MST-006), T&C (REQ-MST-007), and invoice print details (REQ-MST-008). Omitted fields keep their value.',
  })
  @ApiSuccess(200, 'Saved; sent to accounting in the background', {
    ...EX_SETTINGS,
    syncStatus: 'PENDING',
  })
  @ApiError(
    400,
    'Unknown, disabled or wrong-type bank account or list entry, or invalid Udyam/text field (field in details)',
    'VALIDATION_FAILED',
    'Invalid defaultTerritoryId',
  )
  @ApiError(
    409,
    'A chosen bank account or entry is not in accounting yet, or the company is not ready',
    'CONFLICT_STATE',
  )
  @Put('settings')
  updateSettings(@CurrentUser() u: AuthUser, @Body() dto: UpdateSettingsDto, @Req() req: Request) {
    return this.lists.updateSettings(u.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Upload company logo or authorised signature image (PNG/JPG, max 2 MB) for GST invoices (REQ-MST-008)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiSuccess(200, 'Image uploaded to accounting and settings queued for sync', {
    ...EX_SETTINGS,
    syncStatus: 'PENDING',
  })
  @ApiError(400, 'Invalid kind, missing file, unsupported image type, or size > 2 MB', 'VALIDATION_FAILED')
  @ApiError(409, 'Company is not ready in accounting yet', 'CONFLICT_STATE')
  @ApiError(502, 'The accounting service could not be reached or answered with an error', 'ACCOUNTING_ENGINE_ERROR')
  @ApiError(504, 'The accounting service did not answer in time', 'TIMEOUT')
  @Post('settings/print-images/:kind')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  uploadPrintImage(
    @CurrentUser() u: AuthUser,
    @Param('kind', printImageKind) kind: 'logo' | 'signature',
    @Req() req: Request & { file?: UploadedImageFile },
  ) {
    return this.lists.uploadPrintImage(u.id, kind, req.file, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of the settings now' })
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_SETTINGS, syncStatus: 'PENDING' })
  @ApiNotFound('Company (none set up yet)')
  @ApiError(409, 'Nothing to retry: no failed sync for the settings', 'CONFLICT_STATE')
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
  @ApiSuccess(200, 'How many entries were copied per list (0 when already there)', {
    imported: { CUSTOMER_GROUP: 4, SUPPLIER_GROUP: 6, ITEM_GROUP: 5, TERRITORY: 1, UOM: 120 },
  })
  @ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  )
  @ApiError(
    502,
    'The accounting service could not be reached or answered with an error',
    'ACCOUNTING_ENGINE_ERROR',
  )
  @ApiError(504, 'The accounting service did not answer in time', 'TIMEOUT')
  @Post('lists/import-defaults')
  @HttpCode(200)
  importDefaults(@Req() req: Request) {
    return this.lists.importDefaults(requestContext(req));
  }

  @ApiOperation({
    summary:
      'Entries of one list (CUSTOMER_GROUP, SUPPLIER_GROUP, ITEM_GROUP, TERRITORY, UOM, WAREHOUSE)',
  })
  @ApiSuccess(200, 'Entries of the list, active first', [EX_LIST_ENTRY])
  @ApiError(
    400,
    'Unknown list type',
    'VALIDATION_FAILED',
    'list type must be one of CUSTOMER_GROUP, SUPPLIER_GROUP, ITEM_GROUP, TERRITORY, UOM, WAREHOUSE',
  )
  @Get('lists/:type')
  listEntries(@Param('type', listType) type: ListTypeParam) {
    return this.lists.list(type);
  }

  @ApiOperation({
    summary:
      'Add an entry. Groups, territories and units go to accounting; warehouses stay in our app (ADR-017).',
  })
  @ApiSuccess(
    201,
    'Saved; groups, territories and units are sent to accounting in the background, warehouses stay in our app (SUCCESS at once)',
    { ...EX_LIST_ENTRY, syncStatus: 'PENDING', erpName: null },
  )
  @ApiError(
    400,
    'Unknown list type, invalid name, or wholeNumberOnly on a list that is not units',
    'VALIDATION_FAILED',
  )
  @ApiError(
    409,
    'The name exists already in this list',
    'DUPLICATE',
    '"Roll" already exists in this list',
  )
  @ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  )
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
    summary: 'Disable or enable an entry; units: whole numbers only. Rename only if it failed to sync.',
  })
  @ApiSuccess(200, 'Saved; sent to accounting in the background (not for warehouses)', {
    ...EX_LIST_ENTRY,
    isActive: false,
    syncStatus: 'PENDING',
  })
  @ApiValidationError()
  @ApiNotFound('List entry')
  @ApiError(409, 'This entry is a sales default: choose another default first', 'CONFLICT_STATE')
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
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_LIST_ENTRY, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('List entry')
  @ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE')
  @Post('lists/:type/:id/retry-sync')
  @HttpCode(200)
  retryEntry(@Param('type', listType) type: ListTypeParam, @Param('id', uuid) id: string) {
    return this.lists.retryEntry(type, id);
  }

  @ApiOperation({ summary: 'Delete an entry that failed to reach accounting' })
  @ApiSuccess(200, 'Deleted', { id: EX_LIST_ENTRY.id })
  @ApiValidationError()
  @ApiNotFound('List entry')
  @ApiError(409, 'Only an entry that failed to reach accounting can be deleted', 'CONFLICT_STATE')
  @Delete('lists/:type/:id')
  deleteEntry(@Param('type', listType) type: ListTypeParam, @Param('id', uuid) id: string) {
    return this.lists.remove(type, id);
  }
}
