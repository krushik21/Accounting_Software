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
import { EX_ATTRIBUTE, EX_HSN, EX_ITEM, EX_VARIANT } from '../common/api-examples.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { AttributesService } from './attributes.service.js';
import {
  CreateAttributeDto,
  CreateHsnCodeDto,
  CreateItemDto,
  CreateVariantsDto,
  HsnCatalogQuery,
  ListItemsQuery,
  RateRowDto,
  UpdateAttributeDto,
  UpdateHsnCodeDto,
  UpdateItemDto,
} from './dto/items.dto.js';
import { HsnCatalogService } from './hsn-catalog.service.js';
import { HsnService } from './hsn.service.js';
import { ItemsService } from './items.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const NOT_READY = () =>
  ApiError(
    409,
    'The company is not set up in accounting yet, or the record is in a state that blocks this (message says why)',
    'CONFLICT_STATE',
  );
const RETRY_NOTHING = () =>
  ApiError(409, 'Nothing to retry: no failed sync for this record', 'CONFLICT_STATE');
const PENDING = { syncStatus: 'PENDING', erpName: null };

// ---------------- variant options (REQ-ITM-003) ----------------

@ApiTags('items')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('item-attributes')
export class ItemAttributesController {
  constructor(private readonly attributes: AttributesService) {}

  @ApiOperation({ summary: 'Variant options (Colour, Size, Design …) with their values' })
  @ApiSuccess(200, 'All options, by name', [EX_ATTRIBUTE])
  @Get()
  list() {
    return this.attributes.list();
  }

  @ApiOperation({
    summary: 'Create the ready-to-use options Colour, Size and Design (safe to repeat)',
  })
  @ApiSuccess(
    200,
    'All options after the call; new ones are sent to accounting in the background',
    [{ ...EX_ATTRIBUTE, values: [], ...PENDING }],
  )
  @ApiNotFound('Company (none set up yet)')
  @NOT_READY()
  @Post('defaults')
  @HttpCode(200)
  defaults(@CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.attributes.createDefaults(u.id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Add an option: values with short forms (Red = RED), or a number range (Width 44–60 step 2)',
  })
  @ApiSuccess(201, 'Saved; sent to accounting in the background', { ...EX_ATTRIBUTE, ...PENDING })
  @ApiError(
    400,
    'A field is not valid (value or short form twice, range incomplete)',
    'VALIDATION_FAILED',
    'Invalid values',
  )
  @ApiNotFound('Company (none set up yet)')
  @ApiError(
    409,
    'An option with this name exists already',
    'DUPLICATE',
    'An option with this name already exists',
  )
  @NOT_READY()
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateAttributeDto, @Req() req: Request) {
    return this.attributes.create(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'One option with its values and sync status' })
  @ApiSuccess(200, 'The option', EX_ATTRIBUTE)
  @ApiValidationError()
  @ApiNotFound('Option')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.attributes.get(id);
  }

  @ApiOperation({
    summary:
      'Add values, rename an unused value, change an unused range, or disable. The name never changes.',
  })
  @ApiSuccess(200, 'Saved; sent to accounting in the background', {
    ...EX_ATTRIBUTE,
    syncStatus: 'PENDING',
  })
  @ApiValidationError()
  @ApiNotFound('Option')
  @ApiError(
    409,
    'A value or short form exists already',
    'DUPLICATE',
    'A value or short form already exists in this option',
  )
  @ApiError(
    409,
    'The value or range is used by variants (message says which)',
    'CONFLICT_STATE',
    'Variants already use "Red": it cannot be renamed',
  )
  @Patch(':id')
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateAttributeDto,
    @Req() req: Request,
  ) {
    return this.attributes.update(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of this option now' })
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_ATTRIBUTE, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Option')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retry(@Param('id', uuid) id: string) {
    return this.attributes.retrySync(id);
  }
}

// ---------------- shared HSN / SAC list (REQ-ITM-011) ----------------

@ApiTags('items')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('hsn-catalog')
export class HsnCatalogController {
  constructor(private readonly catalog: HsnCatalogService) {}

  @ApiOperation({
    summary:
      'Search the official HSN/SAC list shared by all companies (digits = code starts with, words = description). Pick a code from here when adding an HSN code.',
  })
  @ApiSuccess(200, 'One page of codes, by code; usableOnItems = 6 or 8 digits', {
    codes: [
      { code: '6205', description: "Men's or boys' shirts", kind: 'GOODS', usableOnItems: false },
      { code: '620520', description: 'Of cotton', kind: 'GOODS', usableOnItems: true },
    ],
    total: 2,
    page: 1,
    pageSize: 50,
  })
  @ApiValidationError()
  @Get()
  search(@Query() q: HsnCatalogQuery) {
    return this.catalog.search(q);
  }

  @ApiOperation({
    summary:
      'Copy the official HSN/SAC list from accounting (India Compliance) into the shared list, 500 codes per page. Safe to repeat: adds new codes and updates changed descriptions. GST rates are not copied.',
  })
  @ApiSuccess(200, 'How many codes were read, added and updated', {
    total: 21345,
    added: 21345,
    updated: 0,
  })
  @ApiNotFound('Company (none set up yet)')
  @NOT_READY()
  @ApiError(
    502,
    'The accounting service could not be reached or answered with an error',
    'ACCOUNTING_ENGINE_ERROR',
  )
  @ApiError(504, 'The accounting service did not answer in time', 'TIMEOUT')
  @Post('import')
  @HttpCode(200)
  import(@Req() req: Request) {
    return this.catalog.import(requestContext(req));
  }
}

// ---------------- HSN / SAC (REQ-ITM-006) ----------------

@ApiTags('items')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('hsn-codes')
export class HsnCodesController {
  constructor(private readonly hsn: HsnService) {}

  @ApiOperation({
    summary: 'HSN/SAC codes with their GST rate rows and the rates that apply today',
  })
  @ApiSuccess(200, 'All codes, by code', [EX_HSN])
  @Get()
  list() {
    return this.hsn.list();
  }

  @ApiOperation({
    summary:
      'Add an HSN (goods) or SAC (services, starts with 99) code, 6 or 8 digits, picked from the shared list (description fills in), with its first GST rate rows. Kept in our app; sent to accounting with each item.',
  })
  @ApiSuccess(201, 'Saved (shared by all companies)', { ...EX_HSN, itemCount: 0 })
  @ApiError(
    400,
    'A field is not valid (digits, code not in the shared list, no description, treatment vs rate, overlapping price bands)',
    'VALIDATION_FAILED',
    'Invalid code',
  )
  @ApiError(409, 'This code exists already', 'DUPLICATE', 'This HSN/SAC code already exists')
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateHsnCodeDto) {
    return this.hsn.create(u.id, dto);
  }

  @ApiOperation({ summary: 'One HSN/SAC code with its rate rows' })
  @ApiSuccess(200, 'The code', EX_HSN)
  @ApiValidationError()
  @ApiNotFound('HSN/SAC code')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.hsn.get(id);
  }

  @ApiOperation({
    summary: 'Edit the description (items are sent again), or disable a code no active item uses',
  })
  @ApiSuccess(200, 'Saved', EX_HSN)
  @ApiValidationError()
  @ApiNotFound('HSN/SAC code')
  @ApiError(
    409,
    'Active items still use this code',
    'CONFLICT_STATE',
    '3 active item(s) use this code: move or disable them first',
  )
  @Patch(':id')
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateHsnCodeDto,
    @Req() req: Request,
  ) {
    return this.hsn.update(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Add a GST rate row from a date (optionally for a price band, e.g. garments up to ₹2,500 = 5%). Every item with this code is sent to accounting again.',
  })
  @ApiSuccess(201, 'Row added; items re-sent in the background', EX_HSN)
  @ApiError(
    400,
    'A field is not valid, or the price band overlaps a row of the same date',
    'VALIDATION_FAILED',
    'Invalid validFrom',
  )
  @ApiNotFound('HSN/SAC code')
  @ApiError(
    409,
    'A row with this date and band exists already',
    'DUPLICATE',
    'A rate row with this date and price band already exists',
  )
  @ApiError(409, 'The code is disabled', 'CONFLICT_STATE', 'This HSN/SAC code is disabled')
  @Post(':id/rates')
  addRate(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: RateRowDto,
    @Req() req: Request,
  ) {
    return this.hsn.addRate(u.id, id, dto, requestContext(req));
  }
}

// ---------------- items (REQ-ITM-001, 002, 004, 005, 007, 008, 009) ----------------

@ApiTags('items')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @ApiOperation({ summary: 'Search and list items (paged)' })
  @ApiSuccess(200, 'One page of items, by code', {
    items: [EX_ITEM, EX_VARIANT],
    total: 2,
    page: 1,
    pageSize: 50,
  })
  @ApiValidationError()
  @Get()
  list(@Query() q: ListItemsQuery) {
    return this.items.list(q);
  }

  @ApiOperation({
    summary:
      'Create a goods item, a service item (freight, packing …) or a main item with options (attributeIds). GST comes from the HSN/SAC code. Sent to accounting as a non-stock item in the background.',
  })
  @ApiSuccess(201, 'Saved; sent to accounting in the background', {
    ...EX_ITEM,
    variantCount: 0,
    ...PENDING,
  })
  @ApiError(
    400,
    'A field is not valid (code format, unit, group or HSN missing or disabled, HSN kind vs type, HSN without rate, service with variants or lots, units)',
    'VALIDATION_FAILED',
    'Invalid hsnCodeId',
  )
  @ApiNotFound('Company (none set up yet)')
  @ApiError(
    409,
    'An item with this code exists already',
    'DUPLICATE',
    'An item with this code already exists',
  )
  @NOT_READY()
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateItemDto, @Req() req: Request) {
    return this.items.create(u.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'One item with group, unit, HSN, GST today, options, units, prices and sync status',
  })
  @ApiSuccess(200, 'The item', EX_ITEM)
  @ApiValidationError()
  @ApiNotFound('Item')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.items.get(id);
  }

  @ApiOperation({
    summary:
      'Edit an item. Once used: type, stock unit, lots and options are locked. Variants only change their prices; the rest comes from the main item, and changes on a main item go to its variants.',
  })
  @ApiSuccess(200, 'Saved; sent to accounting in the background', {
    ...EX_ITEM,
    syncStatus: 'PENDING',
  })
  @ApiError(400, 'A field is not valid', 'VALIDATION_FAILED', 'Invalid stockUomId')
  @ApiNotFound('Item')
  @ApiError(
    409,
    'Field locked because the item is used, variant field that comes from the main item, options after variants exist, group or unit not in accounting yet',
    'CONFLICT_STATE',
    'This item is already used on documents: stockUomId cannot change. Disable it and create a new item.',
  )
  @Patch(':id')
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateItemDto,
    @Req() req: Request,
  ) {
    return this.items.update(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Create variants of a main item: every combination of the chosen values (codes like SHIRT-CTN-RED-M). Existing combinations are skipped.',
  })
  @ApiSuccess(
    201,
    'Variants created (sent to accounting after the main item); skipped = codes that existed',
    {
      created: [{ ...EX_VARIANT, ...PENDING }],
      skipped: ['SHIRT-CTN-BLU-M'],
    },
  )
  @ApiError(
    400,
    'Options or values do not match the main item, or more than 500 combinations',
    'VALIDATION_FAILED',
    'Invalid options',
  )
  @ApiNotFound('Item')
  @ApiError(
    409,
    'Not a main item, main item or option disabled, or a generated code is taken',
    'CONFLICT_STATE',
    'This is not a main item: only main items have variants',
  )
  @Post(':id/variants')
  variants(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CreateVariantsDto,
    @Req() req: Request,
  ) {
    return this.items.createVariants(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({
    summary: 'Disable an item (a main item disables its variants). Items are never deleted.',
  })
  @ApiSuccess(200, 'Disabled; sent to accounting in the background', {
    ...EX_ITEM,
    isActive: false,
    syncStatus: 'PENDING',
  })
  @ApiValidationError()
  @ApiNotFound('Item')
  @Post(':id/disable')
  @HttpCode(200)
  disable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.items.setActive(u.id, id, false, requestContext(req));
  }

  @ApiOperation({ summary: 'Enable an item again' })
  @ApiSuccess(200, 'Enabled; sent to accounting in the background', {
    ...EX_ITEM,
    syncStatus: 'PENDING',
  })
  @ApiValidationError()
  @ApiNotFound('Item')
  @ApiError(
    409,
    'Its main item, group, unit or HSN is disabled',
    'CONFLICT_STATE',
    'The main item SHIRT-CTN is disabled: enable it first',
  )
  @Post(':id/enable')
  @HttpCode(200)
  enable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.items.setActive(u.id, id, true, requestContext(req));
  }

  @ApiOperation({ summary: 'Retry a failed sync of this item now' })
  @ApiSuccess(200, 'Failed sync queued again', { ...EX_ITEM, syncStatus: 'PENDING' })
  @ApiValidationError()
  @ApiNotFound('Item')
  @RETRY_NOTHING()
  @Post(':id/retry-sync')
  @HttpCode(200)
  retry(@Param('id', uuid) id: string) {
    return this.items.retrySync(id);
  }
}
