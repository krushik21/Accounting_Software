import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import {
  EX_SUPPLIER,
  EX_SUPPLIER_BANK,
  EX_TDS_SECTION,
} from '../common/api-examples.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { AddressInput } from '../common/party/party-address.dto.js';
import { ContactInput } from '../common/party/party-contact.dto.js';
import {
  CreateSupplierBankAccountDto,
  CreateSupplierDto,
  ListSuppliersQuery,
  TdsLedgerDto,
  UpdateSupplierAddressDto,
  UpdateSupplierBankAccountDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto.js';
import { SuppliersService } from './suppliers.service.js';
import { TdsSectionsService } from './tds-sections.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const NOT_READY = () =>
  ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  );
const RETRY_NOTHING = () =>
  ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE');

// ---------------- TDS Sections (REQ-SUP-001) ----------------

@ApiTags('suppliers')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('tds-sections')
export class TdsSectionsController {
  constructor(private readonly tds: TdsSectionsService) {}

  @ApiOperation({ summary: 'Import TDS sections (Tax Withholding Categories) from accounting (safe to repeat)' })
  @ApiSuccess(200, 'Count of sections available and newly imported', { total: 12, imported: 12 })
  @ApiNotFound('Company (none set up yet)')
  @NOT_READY()
  @ApiError(502, 'Accounting engine unreachable or returned an error', 'ACCOUNTING_ENGINE_ERROR')
  @Post('import')
  @HttpCode(200)
  importSections(@Req() req: Request) {
    return this.tds.importSections(requestContext(req));
  }

  @ApiOperation({ summary: 'List imported TDS sections with current rates and the configured TDS Payable ledger' })
  @ApiSuccess(200, 'Configured TDS Payable ledger and all imported TDS sections', {
    tdsPayableLedger: 'TDS Payable - SKT',
    sections: [EX_TDS_SECTION],
  })
  @ApiNotFound('Company (none set up yet)')
  @NOT_READY()
  @Get()
  list(@Req() req: Request) {
    return this.tds.listSections(requestContext(req));
  }

  @ApiOperation({ summary: 'Set the company TDS Payable ledger account used when syncing TDS categories' })
  @ApiSuccess(200, 'Saved TDS Payable ledger', { tdsPayableLedger: 'TDS Payable - SKT' })
  @ApiValidationError()
  @ApiNotFound('Company (none set up yet)')
  @NOT_READY()
  @Put('ledger')
  setLedger(@CurrentUser() u: AuthUser, @Body() dto: TdsLedgerDto, @Req() req: Request) {
    return this.tds.setLedger(u.id, dto, requestContext(req));
  }
}

// ---------------- Suppliers (REQ-SUP-002..011) ----------------

@ApiTags('suppliers')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @ApiOperation({ summary: 'Search and filter suppliers (paginated)' })
  @ApiSuccess(200, 'Matching suppliers with addresses, contacts, and bank accounts', {
    items: [EX_SUPPLIER],
    total: 1,
    page: 1,
    pageSize: 50,
  })
  @ApiValidationError()
  @Get()
  list(@Query() q: ListSuppliersQuery) {
    return this.suppliers.list(q);
  }

  @ApiOperation({ summary: 'Get one supplier by id with all addresses, contacts, and bank accounts' })
  @ApiSuccess(200, 'Supplier details', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.suppliers.get(id);
  }

  @ApiOperation({ summary: 'Create a supplier with addresses, contacts, and optional bank accounts' })
  @ApiSuccess(201, 'Saved with auto-generated code (SUPP-XXXX); sent to accounting in the background', {
    ...EX_SUPPLIER,
    syncStatus: 'PENDING',
    erpName: null,
  })
  @ApiValidationError()
  @ApiNotFound('Company, supplier group, payment terms, or TDS section')
  @ApiError(409, 'Company not ready, duplicate supplier/GSTIN, or inactive master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSupplierDto, @Req() req: Request) {
    return this.suppliers.create(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update supplier details (supplierType/gstCategory/gstin/pan locked once used)' })
  @ApiSuccess(200, 'Updated; sync queued', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier, supplier group, payment terms, or TDS section')
  @ApiError(409, 'Locked field edited after use, duplicate name/GSTIN, or inactive reference', 'CONFLICT_STATE')
  @Patch(':id')
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: Request,
  ) {
    return this.suppliers.update(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Disable a supplier (blocks new transactions and disables in accounting)' })
  @ApiSuccess(200, 'Supplier disabled', { ...EX_SUPPLIER, isActive: false })
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @Post(':id/disable')
  @HttpCode(200)
  disable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.suppliers.setActive(u.id, id, false, requestContext(req));
  }

  @ApiOperation({ summary: 'Re-enable a disabled supplier' })
  @ApiSuccess(200, 'Supplier enabled', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @Post(':id/enable')
  @HttpCode(200)
  enable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.suppliers.setActive(u.id, id, true, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed supplier sync' })
  @ApiSuccess(200, 'Retry queued', { ...EX_SUPPLIER, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.suppliers.retrySync(id);
  }

  // ---- Addresses ----

  @ApiOperation({ summary: 'Add an address to a supplier' })
  @ApiSuccess(201, 'Address added; supplier sync queued', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @NOT_READY()
  @Post(':id/addresses')
  addAddress(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: AddressInput,
    @Req() req: Request,
  ) {
    return this.suppliers.addAddress(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update or deactivate a supplier address (at least one active primary billing address required)' })
  @ApiSuccess(200, 'Address updated; supplier sync queued', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier or address')
  @NOT_READY()
  @Patch(':id/addresses/:addressId')
  updateAddress(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Param('addressId', uuid) addressId: string,
    @Body() dto: UpdateSupplierAddressDto,
    @Req() req: Request,
  ) {
    return this.suppliers.updateAddress(u.id, id, addressId, dto, requestContext(req));
  }

  // ---- Contacts ----

  @ApiOperation({ summary: 'Add a contact to a supplier' })
  @ApiSuccess(201, 'Contact added; supplier sync queued', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @NOT_READY()
  @Post(':id/contacts')
  addContact(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: ContactInput,
    @Req() req: Request,
  ) {
    return this.suppliers.addContact(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update or deactivate a supplier contact' })
  @ApiSuccess(200, 'Contact updated; supplier sync queued', EX_SUPPLIER)
  @ApiValidationError()
  @ApiNotFound('Supplier or contact')
  @NOT_READY()
  @Patch(':id/contacts/:contactId')
  updateContact(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Param('contactId', uuid) contactId: string,
    @Body() dto: UpdateSupplierContactDto,
    @Req() req: Request,
  ) {
    return this.suppliers.updateContact(u.id, id, contactId, dto, requestContext(req));
  }

  // ---- Bank Accounts ----

  @ApiOperation({ summary: 'List bank accounts for a supplier' })
  @ApiSuccess(200, 'Supplier bank accounts', [EX_SUPPLIER_BANK])
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @Get(':id/bank-accounts')
  listBankAccounts(@Param('id', uuid) id: string) {
    return this.suppliers.listBankAccounts(id);
  }

  @ApiOperation({ summary: 'Add a bank account to a supplier' })
  @ApiSuccess(201, 'Bank account saved; sent to accounting in the background', {
    ...EX_SUPPLIER_BANK,
    syncStatus: 'PENDING',
    erpName: null,
  })
  @ApiValidationError()
  @ApiNotFound('Supplier')
  @ApiError(409, 'Company/supplier not ready or duplicate account number', 'CONFLICT_STATE')
  @Post(':id/bank-accounts')
  addBankAccount(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CreateSupplierBankAccountDto,
    @Req() req: Request,
  ) {
    return this.suppliers.addBankAccount(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update or deactivate a supplier bank account' })
  @ApiSuccess(200, 'Bank account updated; sync queued', EX_SUPPLIER_BANK)
  @ApiValidationError()
  @ApiNotFound('Supplier or bank account')
  @ApiError(409, 'Duplicate account number or invalid state', 'CONFLICT_STATE')
  @Patch(':id/bank-accounts/:bankAccountId')
  updateBankAccount(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Param('bankAccountId', uuid) bankAccountId: string,
    @Body() dto: UpdateSupplierBankAccountDto,
    @Req() req: Request,
  ) {
    return this.suppliers.updateBankAccount(u.id, id, bankAccountId, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed supplier bank account sync' })
  @ApiSuccess(200, 'Retry queued', { ...EX_SUPPLIER_BANK, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Supplier or bank account')
  @RETRY_NOTHING()
  @Post(':id/bank-accounts/:bankAccountId/retry-sync')
  @HttpCode(200)
  retryBankAccount(
    @Param('id', uuid) id: string,
    @Param('bankAccountId', uuid) bankAccountId: string,
  ) {
    return this.suppliers.retryBankAccount(id, bankAccountId);
  }
}
