import { Body, Controller, Headers, Param, Put } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiSuccess } from '../common/api-responses.js';
import { CustomerBankAccountDto, CustomerDto } from './dto/customers.dto.js';
import { CustomersService } from './customers.service.js';

@ApiTags('customers')
@ApiSecurity('service')
@ApiError(401, 'Missing or invalid service token', 'UNAUTHORIZED')
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @ApiOperation({ summary: 'Create or update a Customer with credit limit, addresses, and contacts in ERPNext' })
  @ApiSuccess(200, 'Synced', {
    erpName: 'Meera Garments',
    addresses: [{ ref: 'a1', erpName: 'Meera Garments-Billing' }],
    contacts: [{ ref: 'c1', erpName: 'Meera Shah-Meera Garments' }],
  })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put(':ref')
  upsert(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') _ref: string,
    @Body() dto: CustomerDto,
  ) {
    return this.customers.upsertCustomer(tenantId, dto);
  }

  @ApiOperation({ summary: 'Create or update a Customer Bank Account in ERPNext' })
  @ApiSuccess(200, 'Synced', { erpBankAccount: 'Meera Garments - HDFC Bank' })
  @ApiError(400, 'Invalid payload', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Put(':ref/bank-accounts/:bankRef')
  upsertBank(
    @Headers('x-tenant-id') tenantId: string,
    @Param('ref') _ref: string,
    @Param('bankRef') _bankRef: string,
    @Body() dto: CustomerBankAccountDto,
  ) {
    return this.customers.upsertBankAccount(tenantId, dto);
  }
}
