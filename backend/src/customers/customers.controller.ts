import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { EX_CUSTOMER, EX_CUSTOMER_BANK } from '../common/api-examples.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { AddressInput } from '../common/party/party-address.dto.js';
import { ContactInput } from '../common/party/party-contact.dto.js';
import { CustomersService } from './customers.service.js';
import {
  CreateCustomerBankAccountDto,
  CreateCustomerDto,
  ListCustomersQuery,
  UpdateCustomerAddressDto,
  UpdateCustomerBankAccountDto,
  UpdateCustomerContactDto,
  UpdateCustomerDto,
} from './dto/customers.dto.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const NOT_READY = () =>
  ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  );
const RETRY_NOTHING = () =>
  ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE');

@ApiTags('customers')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @ApiOperation({ summary: 'Search and filter customers (paginated)' })
  @ApiSuccess(200, 'Matching customers with addresses, contacts, and bank accounts', {
    customers: [EX_CUSTOMER],
    total: 1,
    page: 1,
    pageSize: 50,
  })
  @ApiValidationError()
  @Get()
  list(@Query() q: ListCustomersQuery) {
    return this.customers.list(q);
  }

  @ApiOperation({ summary: 'Get one customer by id with all addresses, contacts, and bank accounts' })
  @ApiSuccess(200, 'Customer details', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.customers.get(id);
  }

  @ApiOperation({ summary: 'Create a customer with addresses and contacts' })
  @ApiSuccess(201, 'Saved with auto-generated code (CUST-XXXX); sent to accounting in the background', {
    ...EX_CUSTOMER,
    syncStatus: 'PENDING',
    erpName: null,
  })
  @ApiValidationError()
  @ApiNotFound('Company, customer group, territory, or payment terms')
  @ApiError(409, 'Company not ready, duplicate customer name, or inactive master reference', 'CONFLICT_STATE')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateCustomerDto, @Req() req: Request) {
    return this.customers.create(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update customer details (customerType/gstCategory/gstin/pan locked once used)' })
  @ApiSuccess(200, 'Updated; sync queued', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer, customer group, territory, or payment terms')
  @ApiError(409, 'Locked field edited after use, duplicate name, or inactive reference', 'CONFLICT_STATE')
  @Patch(':id')
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: Request,
  ) {
    return this.customers.update(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Disable a customer (blocks new transactions and disables in accounting)' })
  @ApiSuccess(200, 'Customer disabled', { ...EX_CUSTOMER, isActive: false })
  @ApiValidationError()
  @ApiNotFound('Customer')
  @Post(':id/disable')
  @HttpCode(200)
  disable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.customers.setActive(u.id, id, false, requestContext(req));
  }

  @ApiOperation({ summary: 'Re-enable a disabled customer' })
  @ApiSuccess(200, 'Customer enabled', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer')
  @Post(':id/enable')
  @HttpCode(200)
  enable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.customers.setActive(u.id, id, true, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed customer sync' })
  @ApiSuccess(200, 'Retry queued', { ...EX_CUSTOMER, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Customer')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retrySync(@Param('id', uuid) id: string) {
    return this.customers.retrySync(id);
  }

  // ---- Addresses ----

  @ApiOperation({ summary: 'Add an address to a customer' })
  @ApiSuccess(201, 'Address added; customer sync queued', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer')
  @NOT_READY()
  @Post(':id/addresses')
  addAddress(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: AddressInput,
    @Req() req: Request,
  ) {
    return this.customers.addAddress(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update or deactivate a customer address (at least one active primary billing address required)' })
  @ApiSuccess(200, 'Address updated; customer sync queued', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer or address')
  @NOT_READY()
  @Patch(':id/addresses/:addressId')
  updateAddress(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Param('addressId', uuid) addressId: string,
    @Body() dto: UpdateCustomerAddressDto,
    @Req() req: Request,
  ) {
    return this.customers.updateAddress(u.id, id, addressId, dto, requestContext(req));
  }

  // ---- Contacts ----

  @ApiOperation({ summary: 'Add a contact to a customer' })
  @ApiSuccess(201, 'Contact added; customer sync queued', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer')
  @NOT_READY()
  @Post(':id/contacts')
  addContact(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: ContactInput,
    @Req() req: Request,
  ) {
    return this.customers.addContact(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update or deactivate a customer contact' })
  @ApiSuccess(200, 'Contact updated; customer sync queued', EX_CUSTOMER)
  @ApiValidationError()
  @ApiNotFound('Customer or contact')
  @NOT_READY()
  @Patch(':id/contacts/:contactId')
  updateContact(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Param('contactId', uuid) contactId: string,
    @Body() dto: UpdateCustomerContactDto,
    @Req() req: Request,
  ) {
    return this.customers.updateContact(u.id, id, contactId, dto, requestContext(req));
  }

  // ---- Bank Accounts ----

  @ApiOperation({ summary: 'List bank accounts for a customer' })
  @ApiSuccess(200, 'Customer bank accounts', [EX_CUSTOMER_BANK])
  @ApiValidationError()
  @ApiNotFound('Customer')
  @Get(':id/bank-accounts')
  listBankAccounts(@Param('id', uuid) id: string) {
    return this.customers.listBankAccounts(id);
  }

  @ApiOperation({ summary: 'Add a bank account to a customer' })
  @ApiSuccess(201, 'Bank account saved; sent to accounting in the background', {
    ...EX_CUSTOMER_BANK,
    syncStatus: 'PENDING',
    erpBankAccount: null,
  })
  @ApiValidationError()
  @ApiNotFound('Customer')
  @ApiError(409, 'Company/customer not ready or duplicate account number', 'CONFLICT_STATE')
  @Post(':id/bank-accounts')
  addBankAccount(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CreateCustomerBankAccountDto,
    @Req() req: Request,
  ) {
    return this.customers.addBankAccount(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Update or deactivate a customer bank account' })
  @ApiSuccess(200, 'Bank account updated; sync queued', EX_CUSTOMER_BANK)
  @ApiValidationError()
  @ApiNotFound('Customer or bank account')
  @ApiError(409, 'Duplicate account number or invalid state', 'CONFLICT_STATE')
  @Patch(':id/bank-accounts/:bankAccountId')
  updateBankAccount(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Param('bankAccountId', uuid) bankAccountId: string,
    @Body() dto: UpdateCustomerBankAccountDto,
    @Req() req: Request,
  ) {
    return this.customers.updateBankAccount(u.id, id, bankAccountId, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed customer bank account sync' })
  @ApiSuccess(200, 'Retry queued', { ...EX_CUSTOMER_BANK, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Customer or bank account')
  @RETRY_NOTHING()
  @Post(':id/bank-accounts/:bankAccountId/retry-sync')
  @HttpCode(200)
  retryBankAccount(
    @Param('id', uuid) id: string,
    @Param('bankAccountId', uuid) bankAccountId: string,
  ) {
    return this.customers.retryBankAccount(id, bankAccountId);
  }
}
