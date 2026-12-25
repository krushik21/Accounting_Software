import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PurchaseLineDto {
  @ApiProperty()
  @IsUUID('4')
  itemId!: string;

  @ApiProperty()
  @IsUUID('4')
  uomId!: string;

  @ApiProperty({ example: 100 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;

  @ApiProperty({ example: 250 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;
}

export class CreatePurchaseOrderDto {
  @ApiProperty()
  @IsUUID('4')
  supplierId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  orderDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-12-25' })
  @IsOptional()
  @IsDateString()
  expectedDate?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  paymentTermsId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [PurchaseLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  items!: PurchaseLineDto[];
}

export class PurchaseReceiptLineDto extends PurchaseLineDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  poItemId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'LOT-001' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  lotNumber?: string | null;
}

export class CreatePurchaseReceiptDto {
  @ApiProperty()
  @IsUUID('4')
  supplierId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  purchaseOrderId?: string | null;

  @ApiProperty({ description: 'Warehouse (WAREHOUSE list entry)' })
  @IsUUID('4')
  warehouseId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  receiptDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'CH-1024' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  supplierChallanNo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [PurchaseReceiptLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseReceiptLineDto)
  items!: PurchaseReceiptLineDto[];
}

export class PurchaseReturnLineDto {
  @ApiProperty()
  @IsUUID('4')
  prItemId!: string;

  @ApiProperty({ example: 10 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;
}

export class CreatePurchaseReturnDto {
  @ApiProperty()
  @IsUUID('4')
  purchaseReceiptId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  returnDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Shade variation' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string | null;

  @ApiProperty({ type: [PurchaseReturnLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseReturnLineDto)
  items!: PurchaseReturnLineDto[];
}

export class PurchaseInvoiceLineDto extends PurchaseLineDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  poItemId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  prItemId?: string | null;

  @ApiPropertyOptional({
    description:
      'false = input tax credit not claimed on this line. Default: from the item (s.17(5) flag).',
  })
  @IsOptional()
  @IsBoolean()
  itcEligible?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'LOT-001', description: 'Only for a line with no receipt / delivery: the lot that goes into / out of stock' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  lotNumber?: string | null;
}

export class CreatePurchaseInvoiceDto {
  @ApiProperty()
  @IsUUID('4')
  supplierId!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Required when some goods lines have no receipt / delivery note: the document moves their stock itself',
  })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  purchaseOrderId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  purchaseReceiptId?: string | null;

  @ApiProperty({ example: 'RT/2026/001' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  billNo!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  billDate!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  postingDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  paymentTermsId?: string | null;

  @ApiPropertyOptional({
    description:
      'Deduct TDS on this bill. Default: yes when the supplier has a TDS section, otherwise no.',
  })
  @IsOptional()
  @IsBoolean()
  applyTds?: boolean;

  @ApiPropertyOptional({
    description:
      "Reverse charge on this bill (GST paid by the company, not to the supplier). Default: the supplier's reverse-charge setting.",
  })
  @IsOptional()
  @IsBoolean()
  isReverseCharge?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  tdsCategoryId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [PurchaseInvoiceLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseInvoiceLineDto)
  items!: PurchaseInvoiceLineDto[];
}

export class DebitNoteLineDto {
  @ApiProperty()
  @IsUUID('4')
  piItemId!: string;

  @ApiProperty({ example: 10 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;

  @ApiPropertyOptional({
    example: 10,
    description:
      'How much of qty is goods that physically went back to the supplier. That part leaves your stock when the note is submitted. Only for a bill made from a receipt.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  goodsBackQty?: number;

  @ApiPropertyOptional({
    example: 2,
    description: 'Only on a rate difference: the difference per unit. qty is what it applies to',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  rate?: number;
}

export class CreateDebitNoteDto {
  @ApiProperty()
  @IsUUID('4')
  purchaseInvoiceId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  postingDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Damaged material returned' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string | null;

  @ApiPropertyOptional({
    description: 'A rate difference or claim: money only, nothing returned and no stock moves',
  })
  @IsOptional()
  @IsBoolean()
  rateOnly?: boolean;

  @ApiProperty({ type: [DebitNoteLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DebitNoteLineDto)
  items!: DebitNoteLineDto[];
}

export class PaymentAllocationLineDto {
  @ApiProperty()
  @IsUUID('4')
  purchaseInvoiceId!: string;

  @ApiProperty({ example: 10000, description: 'A minus amount uses credit held on that document. 0 when only kasar or discount closes the bill' })
  @IsNumber({ maxDecimalPlaces: 2 })
  allocatedAmount!: number;

  @ApiPropertyOptional({ example: 200, description: 'Small balance written off (kasar): settles the bill, no money moves for it' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  kasarAmount?: number;

  @ApiPropertyOptional({ example: 2000, description: 'Cash discount for paying early: settles the bill, no money moves for it' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;
}

export class SupplierAdvanceUseDto {
  @ApiProperty({ description: 'The earlier receipt / payment that holds the advance' })
  @IsUUID('4')
  advanceId!: string;

  @ApiProperty()
  @IsUUID('4')
  purchaseInvoiceId!: string;

  @ApiProperty({ example: 5000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;
}

export class CreateSupplierPaymentDto {
  @ApiProperty()
  @IsUUID('4')
  supplierId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  postingDate!: string;

  @ApiProperty({ enum: ['Cash', 'Bank Transfer', 'Cheque', 'UPI'], example: 'Bank Transfer' })
  @IsIn(['Cash', 'Bank Transfer', 'Cheque', 'UPI'])
  modeOfPayment!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Required for Bank Transfer / Cheque / UPI',
  })
  @IsOptional()
  @IsUUID('4')
  bankAccountId?: string | null;

  @ApiProperty({ example: 10000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'UTR123456' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  referenceNo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-12-16' })
  @IsOptional()
  @IsDateString()
  referenceDate?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [PaymentAllocationLineDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationLineDto)
  allocations!: PaymentAllocationLineDto[];

  @ApiPropertyOptional({ type: [SupplierAdvanceUseDto], description: 'Earlier advances set against bills' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupplierAdvanceUseDto)
  advanceUses?: SupplierAdvanceUseDto[];

  @ApiPropertyOptional({ description: 'An advance brought from the old software: no money moves' })
  @IsOptional()
  @IsBoolean()
  isOpening?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: "Deduct TDS on an advance, under the supplier's TDS section. The amount is before TDS.",
  })
  @IsOptional()
  @IsBoolean()
  advanceTds?: boolean;
}

export class StockBalanceQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;
}

export class StockLedgerQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ default: 100, description: 'Newest first; at most 500' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class PurchaseOrderListQuery {
  @ApiPropertyOptional({ description: 'Only this supplier' })
  @IsOptional()
  @IsUUID('4')
  supplierId?: string;

  @ApiPropertyOptional({ description: 'Same as supplierId (used by pick-lists)' })
  @IsOptional()
  @IsUUID('4')
  partyId?: string;

  @ApiPropertyOptional({
    enum: ['DRAFT', 'SUBMITTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'],
  })
  @IsOptional()
  @IsIn(['DRAFT', 'SUBMITTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'])
  status?: string;

  @ApiPropertyOptional({
    description: 'true = only orders that can still receive goods (submitted or partly received)',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  open?: boolean;
}

export class PurchaseReceiptListQuery {
  @ApiPropertyOptional({ description: 'Only this supplier' })
  @IsOptional()
  @IsUUID('4')
  supplierId?: string;

  @ApiPropertyOptional({ description: 'Same as supplierId (used by pick-lists)' })
  @IsOptional()
  @IsUUID('4')
  partyId?: string;

  @ApiPropertyOptional({ description: 'Only receipts against this purchase order' })
  @IsOptional()
  @IsUUID('4')
  purchaseOrderId?: string;

  @ApiPropertyOptional({
    description: 'true = only submitted receipts (what a bill can be raised against)',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  submitted?: boolean;
}


export class PostInvoiceStockDto {
  @ApiProperty({ description: 'The warehouse the goods went into / came out of' })
  @IsUUID('4')
  warehouseId!: string;
}
