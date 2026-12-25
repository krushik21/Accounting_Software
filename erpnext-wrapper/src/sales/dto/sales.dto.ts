import { AdvanceGstDto, AdvanceUseDto } from '../../erpnext/advance.js';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { OpeningBillDto } from '../../erpnext/opening.js';

export class SalesInvoiceLineDto {
  @ApiProperty()
  @IsString()
  itemCode!: string;

  @ApiProperty()
  @IsString()
  uom!: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  qty!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  rate!: number;
}

export class SalesInvoiceDto {
  @ApiPropertyOptional({ type: OpeningBillDto, description: 'An unpaid bill from the old books' })
  @IsOptional()
  @ValidateNested()
  @Type(() => OpeningBillDto)
  opening?: OpeningBillDto;

  @ApiPropertyOptional({ enum: ['SALES', 'JOBWORK'], description: 'Which number series to use' })
  @IsOptional()
  @IsIn(['SALES', 'JOBWORK'])
  series?: 'SALES' | 'JOBWORK';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty()
  @IsString()
  code!: string;

  @ApiProperty()
  @IsString()
  customerErpName!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  postingDate!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  paymentTerms?: string | null;

  @ApiPropertyOptional({ description: 'GST state code of the place of supply; 96 = export' })
  @IsOptional()
  @IsString()
  placeOfSupply?: string | null;

  @ApiPropertyOptional({ description: 'Zero-rated export under LUT' })
  @IsOptional()
  @IsBoolean()
  isExport?: boolean;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  cgstAmount!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  sgstAmount!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  igstAmount!: number;

  @ApiProperty({ enum: ['DRAFT', 'SUBMITTED', 'CANCELLED'] })
  @IsIn(['DRAFT', 'SUBMITTED', 'CANCELLED'])
  status!: 'DRAFT' | 'SUBMITTED' | 'CANCELLED';

  @ApiProperty({ type: [SalesInvoiceLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalesInvoiceLineDto)
  items!: SalesInvoiceLineDto[];
}

export class CreditNoteDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty()
  @IsString()
  code!: string;

  @ApiPropertyOptional({ description: 'A rate difference: money only, no quantity returned' })
  @IsOptional()
  @IsBoolean()
  rateOnly?: boolean;

  @ApiProperty()
  @IsString()
  returnAgainstErpName!: string;

  @ApiProperty()
  @IsString()
  customerErpName!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  postingDate!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Place of supply copied from the invoice' })
  @IsOptional()
  @IsString()
  placeOfSupply?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isExport?: boolean;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  cgstAmount!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  sgstAmount!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  igstAmount!: number;

  @ApiProperty({ enum: ['DRAFT', 'SUBMITTED', 'CANCELLED'] })
  @IsIn(['DRAFT', 'SUBMITTED', 'CANCELLED'])
  status!: 'DRAFT' | 'SUBMITTED' | 'CANCELLED';

  @ApiProperty({ type: [SalesInvoiceLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalesInvoiceLineDto)
  items!: SalesInvoiceLineDto[];
}

export class CustomerPaymentAllocationDto {
  @ApiProperty()
  @IsString()
  invoiceErpName!: string;

  @ApiProperty()
  @IsNumber()
  allocatedAmount!: number;

  @ApiPropertyOptional({ description: 'TDS the customer deducted on this invoice' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  tdsAmount?: number;

  @ApiPropertyOptional({ description: 'Small balance written off on this invoice' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  kasarAmount?: number;

  @ApiPropertyOptional({ description: 'Cash discount given on this invoice' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ type: [String], description: 'Rate-difference notes of this bill, when using credit' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  noteErpNames?: string[];
}

export class CustomerPaymentDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty()
  @IsString()
  code!: string;

  @ApiProperty()
  @IsString()
  customerErpName!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  postingDate!: string;

  @ApiProperty({ example: 'Bank Transfer' })
  @IsString()
  modeOfPayment!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  bankLedger?: string | null;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  referenceNo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  referenceDate?: string | null;

  @ApiPropertyOptional({ description: 'Total TDS the customer deducted (not cash received)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  tdsAmount?: number;

  @ApiProperty({ enum: ['SUBMITTED', 'CANCELLED'] })
  @IsIn(['SUBMITTED', 'CANCELLED'])
  status!: 'SUBMITTED' | 'CANCELLED';

  @ApiProperty({ type: [CustomerPaymentAllocationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomerPaymentAllocationDto)
  allocations!: CustomerPaymentAllocationDto[];

  @ApiPropertyOptional({ type: [AdvanceUseDto], description: 'Earlier advances to set against bills' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdvanceUseDto)
  advances?: AdvanceUseDto[];

  @ApiPropertyOptional({ type: AdvanceGstDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AdvanceGstDto)
  advanceGst?: AdvanceGstDto;

  @ApiPropertyOptional({ description: 'An advance from the old software: no money moves' })
  @IsOptional()
  @IsBoolean()
  isOpening?: boolean;
}
