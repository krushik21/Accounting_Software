import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { ApiError, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { AccountRefDto, DisableAccountDto, NewAccountDto } from './accounts.dto.js';
import { AccountsService } from './accounts.service.js';

const ACCOUNT = {
  name: 'HDFC Business Loan - NFT',
  label: 'HDFC Business Loan',
  parent: 'Secured Loans - NFT',
  isGroup: false,
  rootType: 'Liability',
  accountType: '',
  disabled: false,
};

const cid = (req: Request) => requestContext(req).correlationId ?? 'accounts';

@ApiTags('accounts')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@ApiError(409, 'Not allowed for this account, or the company is not set up in accounting', 'CONFLICT_STATE')
@ApiError(502, 'Accounting cannot be reached', 'ACCOUNTING_ENGINE_ERROR')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @ApiOperation({ summary: "The company's chart of accounts, in tree order" })
  @ApiSuccess(200, 'Groups and accounts', { accounts: [ACCOUNT] })
  @Get()
  list(@Req() req: Request) {
    return this.accounts.list(cid(req));
  }

  @ApiOperation({ summary: 'Add an account or a group under a group' })
  @ApiSuccess(201, 'The new account', ACCOUNT)
  @ApiValidationError()
  @Post()
  create(@Body() dto: NewAccountDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.accounts.create(dto, u.id, cid(req));
  }

  @ApiOperation({ summary: 'Turn an account without entries into a group' })
  @ApiSuccess(200, 'Now a group', { ...ACCOUNT, isGroup: true })
  @ApiValidationError()
  @Post('make-group')
  @HttpCode(200)
  makeGroup(@Body() dto: AccountRefDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.accounts.makeGroup(dto, u.id, cid(req));
  }

  @ApiOperation({ summary: 'Disable or enable an account' })
  @ApiSuccess(200, 'Changed', { ...ACCOUNT, disabled: true })
  @ApiValidationError()
  @Post('disable')
  @HttpCode(200)
  disable(@Body() dto: DisableAccountDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.accounts.setDisabled(dto, u.id, cid(req));
  }
}
