import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class DateRangeQuery {
  @ApiPropertyOptional({ example: '2026-04-01' })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @IsOptional()
  @IsDateString()
  toDate?: string;
}

export class RegisterQuery extends DateRangeQuery {
  @ApiPropertyOptional({ default: 1, description: 'Page of the first table' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 1, description: 'Page of the second table' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page2?: number;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ description: 'true = every row, no paging (for downloads)' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  all?: boolean;
}

export class PartyOutstandingQuery {
  @ApiPropertyOptional({ enum: ['CUSTOMER', 'SUPPLIER'] })
  @IsOptional()
  @IsIn(['CUSTOMER', 'SUPPLIER'])
  partyType?: 'CUSTOMER' | 'SUPPLIER';
}

export class OutstandingPageQuery extends PartyOutstandingQuery {
  @ApiPropertyOptional({ default: 1, description: 'Page of the first table' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 1, description: 'Page of the second table' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page2?: number;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ description: 'true = every row, no paging (for downloads)' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  all?: boolean;
}

export class StockSummaryQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;
}

/** ERPNext reports passed through as they are (the accounting service runs them). */
export const ERP_REPORT_KINDS = [
  'sales-register',
  'purchase-register',
  'receivables',
  'payables',
  'receivables-ageing',
  'payables-ageing',
  'gst-hsn-outward',
  'cash-flow',
  'day-book',
  'customer-ledger-summary',
  'supplier-ledger-summary',
  'item-sales-register',
  'item-purchase-register',
  'gst-sales-register',
  'gst-purchase-register',
  'gst-hsn-inward',
  'gst-balance',
] as const;
export type ErpReportKind = (typeof ERP_REPORT_KINDS)[number];

export class GeneralLedgerQuery {
  @ApiPropertyOptional({ example: '2026-04-01' })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional({ enum: ['Customer', 'Supplier'] })
  @IsOptional()
  @IsIn(['Customer', 'Supplier'])
  partyType?: 'Customer' | 'Supplier';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  party?: string;

  @ApiPropertyOptional({
    description:
      'A customer or supplier of this app (needs partyType). Its accounting name is looked up for you',
  })
  @IsOptional()
  @IsUUID('4')
  partyId?: string;
}

export class AgeingQuery extends PartyOutstandingQuery {
  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Ages are counted up to this date (default today)',
  })
  @IsOptional()
  @IsDateString()
  asOn?: string;
}
