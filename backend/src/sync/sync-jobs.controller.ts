import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  HttpCode,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncWorkerService } from './sync-worker.service.js';

const STATUSES = ['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_REQUIRED', 'FAILED'] as const;

/** Admin view of the sync queue and manual retry (REQ-ARC-014, REQ-COM-007). */
@ApiTags('sync-jobs')
@ApiBearerAuth('user')
@Controller('sync-jobs')
export class SyncJobsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly worker: SyncWorkerService,
  ) {}

  @ApiOperation({ summary: 'List sync jobs, newest first (filter by status and/or entity type)' })
  @ApiQuery({ name: 'status', required: false, enum: STATUSES })
  @ApiQuery({ name: 'entityType', required: false })
  @Get()
  list(@Query('status') status?: string, @Query('entityType') entityType?: string) {
    if (status && !(STATUSES as readonly string[]).includes(status)) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        `status must be one of ${STATUSES.join(', ')}`,
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.prisma.syncJob.findMany({
      where: {
        status: status as (typeof STATUSES)[number] | undefined,
        entityType: entityType || undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      omit: { payload: true },
    });
  }

  @ApiOperation({ summary: 'Retry a FAILED or RETRY_REQUIRED job now' })
  @Post(':id/retry')
  @HttpCode(200)
  async retry(@Param('id', new ParseUUIDPipe()) id: string) {
    const job = await this.worker.retry(id);
    if (!job) {
      const exists = await this.prisma.syncJob.findUnique({ where: { id } });
      if (!exists)
        throw new AppError(ErrorCode.NOT_FOUND, 'Sync job not found', HttpStatus.NOT_FOUND);
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        `Only FAILED or RETRY_REQUIRED jobs can be retried (this one is ${exists.status})`,
        HttpStatus.CONFLICT,
      );
    }
    return this.prisma.syncJob.findUnique({ where: { id: job.id }, omit: { payload: true } });
  }
}
