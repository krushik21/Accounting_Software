import { Controller, Get, Headers, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiSuccess } from '../common/api-responses.js';
import { AccountingReportQuery, MonthQuery } from './dto/reports.dto.js';
import { ERP_REPORTS, isErpReportKind, ReportsService } from './reports.service.js';

const EX_REPORT = { columns: [{ label: 'Account', fieldname: 'account' }], result: [] };

@ApiTags('reports')
@ApiSecurity('service')
@ApiError(401, 'Missing or invalid service token', 'UNAUTHORIZED')
@ApiHeader({ name: 'X-Tenant-Id', required: true })
@Controller('reports/accounting')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @ApiOperation({ summary: 'Run ERPNext Trial Balance report' })
  @ApiSuccess(200, 'Trial Balance', EX_REPORT)
  @ApiError(400, 'Invalid query', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Get('trial-balance')
  trialBalance(@Headers('x-tenant-id') tenantId: string, @Query() q: AccountingReportQuery) {
    return this.reports.trialBalance(tenantId, q);
  }

  @ApiOperation({ summary: 'Run ERPNext Profit and Loss Statement' })
  @ApiSuccess(200, 'Profit and Loss', EX_REPORT)
  @ApiError(400, 'Invalid query', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Get('profit-and-loss')
  profitAndLoss(@Headers('x-tenant-id') tenantId: string, @Query() q: AccountingReportQuery) {
    return this.reports.profitAndLoss(tenantId, q);
  }

  @ApiOperation({ summary: 'Run ERPNext Balance Sheet' })
  @ApiSuccess(200, 'Balance Sheet', EX_REPORT)
  @ApiError(400, 'Invalid query', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Get('balance-sheet')
  balanceSheet(@Headers('x-tenant-id') tenantId: string, @Query() q: AccountingReportQuery) {
    return this.reports.balanceSheet(tenantId, q);
  }

  @ApiOperation({ summary: 'Run ERPNext General Ledger report' })
  @ApiSuccess(200, 'General Ledger', EX_REPORT)
  @ApiError(400, 'Invalid query', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Get('general-ledger')
  generalLedger(@Headers('x-tenant-id') tenantId: string, @Query() q: AccountingReportQuery) {
    return this.reports.generalLedger(tenantId, q);
  }

  @ApiOperation({ summary: 'GSTR-3B of one month, worked out by India Compliance' })
  @ApiSuccess(200, 'GSTR-3B figures', {
    outwardSupplies: { taxableValue: 1000, cgst: 25, sgst: 25, igst: 0 },
    eligibleItc: { cgst: 10, sgst: 10, igst: 0 },
  })
  @ApiError(400, 'Invalid query', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found', 'TENANT_NOT_FOUND')
  @Get('gstr-3b')
  gstr3b(@Headers('x-tenant-id') tenantId: string, @Query() q: MonthQuery) {
    return this.reports.gstr3b(tenantId, q.month);
  }

  @ApiOperation({ summary: 'Run one of the other ERPNext reports (day book, cash flow, registers, GST)' })
  @ApiParam({ name: 'kind', enum: Object.keys(ERP_REPORTS) })
  @ApiSuccess(200, 'Report table', EX_REPORT)
  @ApiError(400, 'Invalid query', 'VALIDATION_FAILED')
  @ApiError(404, 'Tenant not found or unknown report', 'NOT_FOUND')
  @Get(':kind')
  erpReport(
    @Headers('x-tenant-id') tenantId: string,
    @Param('kind') kind: string,
    @Query() q: AccountingReportQuery,
  ) {
    if (!isErpReportKind(kind)) throw new NotFoundException(`Unknown report: ${kind}`);
    return this.reports.erpReport(tenantId, kind, q);
  }
}
