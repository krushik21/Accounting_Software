import {
  Body,
  Controller,
  Delete,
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
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import {
  CancelJournalDto,
  CreateJournalDto,
  JournalListQuery,
  ReverseJournalDto,
  UpdateJournalDto,
  VersionDto,
} from './dto/journals.dto.js';
import { JournalsService } from './journals.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const MADE = { id: '7f9c2ba4-e88f-4a1b-9c3d-2b6f0a1d5e77', code: 'JV-0001', version: 1 };
const ROW = {
  id: MADE.id,
  code: 'JV-0001',
  postingDate: '2026-12-24',
  kind: 'JOURNAL',
  narration: 'December salary',
  total: 40000,
  status: 'SUBMITTED',
  version: 2,
  syncStatus: 'SUCCESS',
  syncError: null,
};

@ApiTags('journal entries')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('journals')
export class JournalsController {
  constructor(private readonly journals: JournalsService) {}

  @ApiOperation({ summary: 'Journal entries, newest first' })
  @ApiSuccess(200, 'One page', { docs: [ROW], total: 1, page: 1, pageSize: 20 })
  @ApiValidationError()
  @Get()
  list(@Query() q: JournalListQuery) {
    return this.journals.list(q);
  }

  @ApiOperation({ summary: 'One entry with its lines and history' })
  @ApiSuccess(200, 'The entry', {
    ...ROW,
    lines: [{ account: 'Salary - NFT', debit: 40000, credit: 0, note: null }],
    history: [{ action: 'CREATE', by: 'Owner', at: '2026-12-24T10:00:00.000Z' }],
  })
  @ApiNotFound('Journal entry')
  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.journals.get(id);
  }

  @ApiOperation({ summary: 'Save a draft' })
  @ApiSuccess(201, 'Saved', MADE)
  @ApiValidationError()
  @ApiError(409, 'The books are locked for this date', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting cannot be reached', 'ACCOUNTING_ENGINE_ERROR')
  @Post()
  create(@Body() dto: CreateJournalDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.journals.create(u.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Change a draft' })
  @ApiSuccess(200, 'Saved', MADE)
  @ApiValidationError()
  @ApiNotFound('Journal entry')
  @ApiError(409, 'Not a draft, or changed by someone else', 'CONFLICT_STATE')
  @Patch(':id')
  update(
    @Param('id', uuid) id: string,
    @Body() dto: UpdateJournalDto,
    @CurrentUser() u: AuthUser,
    @Req() req: Request,
  ) {
    return this.journals.update(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Delete a draft' })
  @ApiSuccess(200, 'Deleted', null)
  @ApiNotFound('Journal entry')
  @ApiError(409, 'Not a draft, or changed by someone else', 'CONFLICT_STATE')
  @Delete(':id')
  async remove(@Param('id', uuid) id: string, @Query() q: VersionDto, @CurrentUser() u: AuthUser) {
    await this.journals.remove(u.id, id, q.version);
    return null;
  }

  @ApiOperation({ summary: 'Post a draft to the books' })
  @ApiSuccess(200, 'Posted and queued for accounting', MADE)
  @ApiValidationError()
  @ApiNotFound('Journal entry')
  @ApiError(409, 'Not a draft, changed by someone else, or the books are locked', 'CONFLICT_STATE')
  @Post(':id/submit')
  @HttpCode(200)
  submit(
    @Param('id', uuid) id: string,
    @Body() dto: VersionDto,
    @CurrentUser() u: AuthUser,
    @Req() req: Request,
  ) {
    return this.journals.submit(u.id, id, dto.version, requestContext(req));
  }

  @ApiOperation({ summary: 'Cancel a posted entry' })
  @ApiSuccess(200, 'Cancelled and queued for accounting', MADE)
  @ApiValidationError()
  @ApiNotFound('Journal entry')
  @ApiError(409, 'Still syncing, reversed, or the books are locked', 'CONFLICT_STATE')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', uuid) id: string,
    @Body() dto: CancelJournalDto,
    @CurrentUser() u: AuthUser,
    @Req() req: Request,
  ) {
    return this.journals.cancel(u.id, id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Make a draft that undoes a posted entry' })
  @ApiSuccess(201, 'The reversing draft', MADE)
  @ApiValidationError()
  @ApiNotFound('Journal entry')
  @ApiError(409, 'Not posted, already reversed, or itself a reversal', 'CONFLICT_STATE')
  @Post(':id/reverse')
  reverse(@Param('id', uuid) id: string, @Body() dto: ReverseJournalDto, @CurrentUser() u: AuthUser) {
    return this.journals.reverse(u.id, id, dto);
  }

  @ApiOperation({ summary: 'Send a failed entry to accounting again' })
  @ApiSuccess(200, 'Queued again', { id: MADE.id })
  @ApiNotFound('Journal entry')
  @ApiError(409, 'Nothing to retry', 'CONFLICT_STATE')
  @Post(':id/retry-sync')
  @HttpCode(200)
  retry(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) {
    return this.journals.retry(u.id, id);
  }
}
