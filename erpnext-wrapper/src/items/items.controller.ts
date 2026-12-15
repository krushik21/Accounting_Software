import { Body, Controller, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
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
