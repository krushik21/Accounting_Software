import { Body, Controller, Get, Headers, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiServiceAuth, ApiSuccess } from '../common/api-responses.js';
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

@ApiTags('accounts')
@ApiBearerAuth('service')
@ApiServiceAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @ApiOperation({ summary: "The company's chart of accounts, in tree order" })
  @ApiSuccess(200, 'Groups and accounts', { accounts: [ACCOUNT] })
  @Get()
  list(@Headers('x-tenant-id') tenantId: string) {
    return this.accounts.list(tenantId);
  }

  @ApiOperation({ summary: 'Add an account or a group under a group' })
  @ApiSuccess(201, 'The new account', ACCOUNT)
  @ApiError(409, 'The name is used, or the parent does not allow it', 'CONFLICT_STATE')
  @ApiError(422, 'ERPNext refused it', 'ENGINE_VALIDATION_ERROR')
  @Post()
  create(@Headers('x-tenant-id') tenantId: string, @Body() dto: NewAccountDto) {
    return this.accounts.create(tenantId, dto);
  }

  @ApiOperation({ summary: 'Turn an account without entries into a group' })
  @ApiSuccess(200, 'Now a group', { ...ACCOUNT, isGroup: true })
  @ApiError(409, 'It has entries or the software uses it', 'CONFLICT_STATE')
  @Post('make-group')
  @HttpCode(200)
  makeGroup(@Headers('x-tenant-id') tenantId: string, @Body() dto: AccountRefDto) {
    return this.accounts.makeGroup(tenantId, dto);
  }

  @ApiOperation({ summary: 'Disable or enable an account' })
  @ApiSuccess(200, 'Changed', { ...ACCOUNT, disabled: true })
  @ApiError(409, 'It has a balance or the software uses it', 'CONFLICT_STATE')
  @Post('disable')
  @HttpCode(200)
  disable(@Headers('x-tenant-id') tenantId: string, @Body() dto: DisableAccountDto) {
    return this.accounts.setDisabled(tenantId, dto);
  }
}
