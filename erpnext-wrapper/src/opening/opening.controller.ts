import { Body, Controller, Headers, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiServiceAuth, ApiSuccess } from '../common/api-responses.js';
import { OpeningBalanceDto } from './opening.dto.js';
import { OpeningService } from './opening.service.js';

@ApiTags('opening balances')
@ApiBearerAuth('service')
@ApiServiceAuth()
@Controller()
export class OpeningController {
  constructor(private readonly opening: OpeningService) {}

  @ApiOperation({ summary: 'Post or cancel an opening cash or bank balance' })
  @ApiSuccess(200, 'The journal entry in the books', { erpName: 'ACC-JV-2026-00001' })
  @ApiError(422, 'ERPNext refused the entry', 'ENGINE_VALIDATION_ERROR')
  @Put('opening-balances/:ref')
  sync(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: OpeningBalanceDto,
  ) {
    return this.opening.sync(tenantId, dto, ref);
  }
}
