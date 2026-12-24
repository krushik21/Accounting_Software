import { Body, Controller, Headers, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiServiceAuth, ApiSuccess } from '../common/api-responses.js';
import { JournalDto } from './journals.dto.js';
import { JournalsService } from './journals.service.js';

@ApiTags('journal entries')
@ApiBearerAuth('service')
@ApiServiceAuth()
@Controller('journal-entries')
export class JournalsController {
  constructor(private readonly journals: JournalsService) {}

  @ApiOperation({ summary: 'Post or cancel a journal entry; sending it again makes no second one' })
  @ApiSuccess(200, 'The entry in the books', { erpName: 'ACC-JV-2026-00001' })
  @ApiError(422, 'ERPNext refused the entry', 'ENGINE_VALIDATION_ERROR')
  @Put(':ref')
  sync(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') ref: string,
    @Body() dto: JournalDto,
  ) {
    return this.journals.sync(tenantId, dto, ref);
  }
}
