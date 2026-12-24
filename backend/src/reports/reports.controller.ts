import { Controller, Get, Param, ParseEnumPipe, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { requestContext } from '../auth/request-context.js';
import {
  EX_GSTR1,
  EX_GSTR3B,
  EX_OUTSTANDING,
  EX_REPORT_TABLE,
  EX_STOCK,
} from '../common/api-examples.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import {
  AgeingQuery,
  DateRangeQuery,
  ERP_REPORT_KINDS,
  type ErpReportKind,
  GeneralLedgerQuery,
  OutstandingPageQuery,
  RegisterQuery,
  StockSummaryQuery,
} from './dto/reports.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('reports')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('reports')
export class AccountingReportsController {
  constructor(private readonly reports: ReportsService) {}

  @ApiOperation({ summary: 'Purchase Register (submitted Purchase Invoices and Debit Notes)' })
  @ApiSuccess(200, 'Purchase Register', {
    summary: { invoiceCount: 1, grossPurchases: 26250 },
    invoices: [],
    debitNotes: [],
  })
  @ApiValidationError()
  @Get('purchase-register')
  purchaseRegister(@Query() q: RegisterQuery) {
    return this.reports.purchaseRegister(q);
  }

  @ApiOperation({ summary: 'Sales Register (submitted Sales Invoices and Credit Notes)' })
  @ApiSuccess(200, 'Sales Register', {
    summary: { invoiceCount: 1, grossSales: 21000 },
    invoices: [],
    creditNotes: [],
  })
  @ApiValidationError()
  @Get('sales-register')
  salesRegister(@Query() q: RegisterQuery) {
    return this.reports.salesRegister(q);
  }

  @ApiOperation({ summary: 'Party Outstanding (Receivables & Payables from submitted invoices)' })
  @ApiSuccess(200, 'Party Outstanding', EX_OUTSTANDING)
  @ApiValidationError()
  @Get('party-outstanding')
  partyOutstanding(@Query() q: OutstandingPageQuery) {
    return this.reports.partyOutstanding(q);
  }

  @ApiOperation({ summary: 'Ageing of receivables and payables: 0-30, 31-60, 61-90, over 90 days' })
  @ApiSuccess(200, 'Ageing', {
    asOn: '2026-12-21',
    receivables: {
      rows: [],
      totals: { current: 0, days31to60: 0, days61to90: 0, over90: 0, total: 0 },
    },
    payables: {
      rows: [],
      totals: { current: 0, days31to60: 0, days61to90: 0, over90: 0, total: 0 },
    },
  })
  @ApiValidationError()
  @Get('ageing')
  ageing(@Query() q: AgeingQuery) {
    return this.reports.ageing(q);
  }

  @ApiOperation({ summary: 'TDS deducted from suppliers (to deposit) and by customers (to claim)' })
  @ApiSuccess(200, 'TDS report', {
    summary: { tdsToDeposit: 0, tdsClaimable: 0 },
    bySection: [],
    deducted: [],
    byCustomers: [],
  })
  @ApiValidationError()
  @Get('tds')
  tds(@Query() q: DateRangeQuery, @Req() req: Request) {
    return this.reports.tdsReport(q, requestContext(req));
  }

  @ApiOperation({ summary: 'Local Stock Summary per item, warehouse, UOM, and lot' })
  @ApiSuccess(200, 'Stock Summary', [EX_STOCK])
  @ApiValidationError()
  @Get('stock-summary')
  stockSummary(@Query() q: StockSummaryQuery) {
    return this.reports.stockSummary(q);
  }

  @ApiOperation({ summary: 'Documents that have not reached accounting yet (reports are incomplete)' })
  @ApiSuccess(200, 'Unsynced documents', {
    total: 1,
    failed: 1,
    waiting: 0,
    documents: [{ type: 'Purchase bill', side: 'purchase', code: 'PINV-0001', failed: true }],
  })
  @Get('unsynced')
  unsynced() {
    return this.reports.unsynced();
  }

  @ApiOperation({ summary: 'Trial Balance from ERPNext accounting engine' })
  @ApiSuccess(200, 'Trial Balance', EX_REPORT_TABLE)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('trial-balance')
  trialBalance(@Query() q: DateRangeQuery, @Req() req: Request) {
    return this.reports.erpFinancialReport('trial-balance', q, requestContext(req));
  }

  @ApiOperation({ summary: 'Profit & Loss Statement from ERPNext accounting engine' })
  @ApiSuccess(200, 'Profit and Loss', EX_REPORT_TABLE)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('profit-and-loss')
  profitAndLoss(@Query() q: DateRangeQuery, @Req() req: Request) {
    return this.reports.erpFinancialReport('profit-and-loss', q, requestContext(req));
  }

  @ApiOperation({ summary: 'Balance Sheet from ERPNext accounting engine' })
  @ApiSuccess(200, 'Balance Sheet', EX_REPORT_TABLE)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('balance-sheet')
  balanceSheet(@Query() q: DateRangeQuery, @Req() req: Request) {
    return this.reports.erpFinancialReport('balance-sheet', q, requestContext(req));
  }

  @ApiOperation({ summary: 'General Ledger from ERPNext accounting engine' })
  @ApiSuccess(200, 'General Ledger', EX_REPORT_TABLE)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('general-ledger')
  generalLedger(@Query() q: GeneralLedgerQuery, @Req() req: Request) {
    return this.reports.erpFinancialReport('general-ledger', q, requestContext(req));
  }

  @ApiOperation({
    summary: 'Day book, cash flow, ledger summaries, item-wise and GST registers from ERPNext',
  })
  @ApiParam({ name: 'kind', enum: ERP_REPORT_KINDS })
  @ApiSuccess(200, 'Report table', EX_REPORT_TABLE)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('erp/:kind')
  erpReport(
    @Param('kind', new ParseEnumPipe(ERP_REPORT_KINDS)) kind: ErpReportKind,
    @Query() q: DateRangeQuery,
    @Req() req: Request,
  ) {
    return this.reports.erpFinancialReport(kind, q, requestContext(req));
  }
}

@ApiTags('gst-reports')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('reports/gst')
export class GstReportsController {
  constructor(private readonly reports: ReportsService) {}

  @ApiOperation({ summary: 'GSTR-1 Outward Supplies Report (B2B, B2C, CDNR, HSN Summary)' })
  @ApiSuccess(200, 'GSTR-1', EX_GSTR1)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('gstr-1')
  gstr1(@Query() q: DateRangeQuery, @Req() req: Request) {
    return this.reports.gstr1(q, requestContext(req));
  }

  @ApiOperation({ summary: 'GSTR-3B Summary (Output GST, Input ITC, Reverse Charge, Net Payable)' })
  @ApiSuccess(200, 'GSTR-3B', EX_GSTR3B)
  @ApiValidationError()
  @ApiNotFound('Company')
  @ApiError(409, 'Company not ready', 'CONFLICT_STATE')
  @ApiError(502, 'Accounting engine error', 'ACCOUNTING_ENGINE_ERROR')
  @Get('gstr-3b')
  gstr3b(@Query() q: DateRangeQuery, @Req() req: Request) {
    return this.reports.gstr3b(q, requestContext(req));
  }

  @ApiOperation({ summary: 'HSN-wise Outward and Inward GST Summary' })
  @ApiSuccess(200, 'HSN Summary', { outward: [], inward: [] })
  @ApiValidationError()
  @Get('hsn-summary')
  hsnSummary(@Query() q: DateRangeQuery) {
    return this.reports.hsnSummary(q);
  }
}
