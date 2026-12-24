import {
  Controller,
  Get,
  Param,
  ParseBoolPipe,
  ParseEnumPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiError, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { IMPORT_KINDS, type ImportKind } from './columns.js';
import { ImportsService, requireFile } from './imports.service.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EX_RESULT = {
  saved: false,
  total: 1,
  ok: 0,
  failed: 1,
  headers: ['Name'],
  rows: [{ row: 2, name: 'Meera Garments', values: { Name: 'Meera Garments' }, errors: ['City is empty'] }],
};

@ApiTags('imports')
@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @ApiOperation({ summary: 'Sample Excel file to fill for a bulk import' })
  @ApiParam({ name: 'kind', enum: IMPORT_KINDS })
  @ApiSuccess(200, 'The reply is the .xlsx file itself, not this envelope', 'the file')
  @ApiValidationError()
  @Get(':kind/template')
  async template(
    @Param('kind', new ParseEnumPipe(IMPORT_KINDS)) kind: ImportKind,
    @Res() res: Response,
  ) {
    const file = await this.imports.sample(kind);
    res
      .setHeader('content-type', XLSX)
      .setHeader('content-disposition', `attachment; filename="${kind}-sample.xlsx"`)
      .send(file);
  }

  @ApiOperation({ summary: 'Check a filled file (save=false), or also save its good rows (save=true)' })
  @ApiParam({ name: 'kind', enum: IMPORT_KINDS })
  @ApiQuery({ name: 'save', type: Boolean })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiSuccess(201, 'Every row with what is wrong with it, if anything', EX_RESULT)
  @ApiValidationError()
  @ApiError(400, 'Unreadable file, missing column or too many rows', 'VALIDATION_FAILED')
  @Post(':kind')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  run(
    @Param('kind', new ParseEnumPipe(IMPORT_KINDS)) kind: ImportKind,
    @Query('save', ParseBoolPipe) save: boolean,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentUser() u: AuthUser,
    @Req() req: Request,
  ) {
    return this.imports.run(kind, requireFile(file), save, u.id, requestContext(req));
  }
}
