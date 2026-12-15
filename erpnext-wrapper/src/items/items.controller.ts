import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import {
  ApiEngineErrors,
  ApiServiceAuth,
  ApiSuccess,
  ApiTenantErrors,
} from '../common/api-responses.js';
import { tenantOf } from '../companies/companies.controller.js';
import { ItemAttributeDto, ItemDto } from './dto/items.dto.js';
import { ItemsService } from './items.service.js';

@ApiTags('items')
@ApiBearerAuth('service')
@ApiHeader({ name: 'X-Tenant-Id', required: true, description: "The Main Backend's company id" })
@ApiServiceAuth()
@ApiTenantErrors()
@Controller()
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @ApiOperation({
    summary:
      "One page of ERPNext's official HSN/SAC list (India Compliance GST HSN Code), in code order – REQ-ITM-011",
  })
  @ApiQuery({ name: 'start', required: false, example: 0 })
  @ApiQuery({ name: 'limit', required: false, example: 500, description: '1–1000' })
  @ApiSuccess(200, 'Codes with descriptions; next = start of the next page, null after the last', {
    codes: [{ code: '620520', description: 'Of cotton' }],
    next: 500,
  })
  @ApiEngineErrors(false)
  @Get('hsn-codes')
  hsnCatalog(
    @Req() req: AuthedRequest,
    @Query('start', new DefaultValuePipe(0), ParseIntPipe) start: number,
    @Query('limit', new DefaultValuePipe(500), ParseIntPipe) limit: number,
  ) {
    return this.items.hsnCatalog(
      tenantOf(req),
      Math.max(0, start),
      Math.min(Math.max(1, limit), 1000),
    );
  }

  @ApiOperation({
    summary:
      'Make the Item Attribute (variant option) match this state (idempotent) – REQ-ITM-003. An option without values is created once it has values (erpName null until then).',
  })
  @ApiSuccess(200, 'Item Attribute matches the request', { erpName: 'Colour' })
  @ApiEngineErrors()
  @Put('item-attributes/:ref')
  attribute(
    @Req() req: AuthedRequest,
    @Param('ref', ParseUUIDPipe) _ref: string,
    @Body() dto: ItemAttributeDto,
  ) {
    return this.items.upsertAttribute(tenantOf(req), dto);
  }

  @ApiOperation({
    summary:
      'Make the Item match this state as a non-stock item with HSN and GST rows (idempotent) – REQ-ITM-010. Main items become templates, variants link to them. 409 when the company has no GST template for a rate.',
  })
  @ApiSuccess(200, 'Item matches the request', { erpName: 'SHIRT-CTN-RED-M' })
  @ApiEngineErrors()
  @Put('items/:ref')
  item(@Req() req: AuthedRequest, @Param('ref', ParseUUIDPipe) _ref: string, @Body() dto: ItemDto) {
    return this.items.upsertItem(tenantOf(req), dto);
  }
}
