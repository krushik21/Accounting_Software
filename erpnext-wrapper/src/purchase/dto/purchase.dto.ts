import { AdvanceUseDto } from '../../erpnext/advance.js';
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

export class PurchaseInvoiceLineDto {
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

  @ApiPropertyOptional({ description: 'false = ITC blocked on this line (s.17(5))' })
  @IsOptional()
  @IsBoolean()
  itcEligible?: boolean;
}

export class BillAdvanceDto {
  @ApiProperty()
  @IsString()
  paymentErpName!: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount!: number;
}

export class PurchaseInvoiceDto {
  @ApiPropertyOptional({
    type: () => [BillAdvanceDto],
    description: 'Advances with TDS already cut, set against this bill as it is submitted',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BillAdvanceDto)
  advances?: BillAdvanceDto[];

  @ApiPropertyOptional({ type: OpeningBillDto, description: 'An unpaid bill from the old books' })
  @IsOptional()
  @ValidateNested()
  @Type(() => OpeningBillDto)
  opening?: OpeningBillDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty()
  @IsString()
  code!: string;

  @ApiProperty()
  @IsString()
  supplierErpName!: string;

  @ApiProperty()
  @IsString()
  billNo!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  billDate!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  postingDate!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  paymentTerms?: string | null;

  @ApiProperty()
  @IsBoolean()
  applyTds!: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  tdsCategory?: string | null;

  @ApiPropertyOptional({ description: 'Reverse charge bill (GST paid by the company)' })
  @IsOptional()
  @IsBoolean()
  isReverseCharge?: boolean;

  @ApiPropertyOptional({ description: 'GST state code of the place of supply, e.g. 24' })
  @IsOptional()
  @IsString()
  placeOfSupply?: string | null;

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

  @ApiProperty({ type: [PurchaseInvoiceLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseInvoiceLineDto)
  items!: PurchaseInvoiceLineDto[];
}

export class DebitNoteDto {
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
  supplierErpName!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  postingDate!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isReverseCharge?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  placeOfSupply?: string | null;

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

  @ApiProperty({ type: [PurchaseInvoiceLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseInvoiceLineDto)
  items!: PurchaseInvoiceLineDto[];
}

export class PaymentAllocationDto {
  @ApiProperty()
  @IsString()
  invoiceErpName!: string;

  @ApiProperty()
  @IsNumber()
  allocatedAmount!: number;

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

export class SupplierPaymentDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty()
  @IsString()
  code!: string;

  @ApiProperty()
  @IsString()
  supplierErpName!: string;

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

  @ApiProperty({ enum: ['DRAFT', 'SUBMITTED', 'CANCELLED'] })
  @IsIn(['DRAFT', 'SUBMITTED', 'CANCELLED'])
  status!: 'DRAFT' | 'SUBMITTED' | 'CANCELLED';

  @ApiProperty({ type: [PaymentAllocationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationDto)
  allocations!: PaymentAllocationDto[];

  @ApiPropertyOptional({ type: [AdvanceUseDto], description: 'Earlier advances to set against bills' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdvanceUseDto)
  advances?: AdvanceUseDto[];

  @ApiPropertyOptional({ description: 'Cut TDS on this advance under this Tax Withholding Category' })
  @IsOptional()
  @IsString()
  tdsCategory?: string;

  @ApiPropertyOptional({ description: 'An advance from the old software: no money moves' })
  @IsOptional()
  @IsBoolean()
  isOpening?: boolean;
}
