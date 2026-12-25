import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
  IsBoolean,
  Max,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SalesLineDto {
  @ApiProperty()
  @IsUUID('4')
  itemId!: string;

  @ApiProperty()
  @IsUUID('4')
  uomId!: string;

  @ApiProperty({ example: 50 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;

  @ApiProperty({ example: 400 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;
}

export class CreateSalesOrderDto {
  @ApiProperty()
  @IsUUID('4')
  customerId!: string;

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

  @ApiProperty({ type: [SalesLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SalesLineDto)
  items!: SalesLineDto[];
}

export class DeliveryNoteLineDto extends SalesLineDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  soItemId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'LOT-001' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  lotNumber?: string | null;
}

export class CreateDeliveryNoteDto {
  @ApiProperty()
  @IsUUID('4')
  customerId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  salesOrderId?: string | null;

  @ApiProperty({ description: 'Warehouse (WAREHOUSE list entry)' })
  @IsUUID('4')
  warehouseId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  deliveryDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [DeliveryNoteLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DeliveryNoteLineDto)
  items!: DeliveryNoteLineDto[];
}

export class SalesReturnLineDto {
  @ApiProperty()
  @IsUUID('4')
  dlnItemId!: string;

  @ApiProperty({ example: 5 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;
}

export class CreateSalesReturnDto {
  @ApiProperty()
  @IsUUID('4')
  deliveryNoteId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  returnDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Shade variation' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string | null;

  @ApiProperty({ type: [SalesReturnLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SalesReturnLineDto)
  items!: SalesReturnLineDto[];
}

export class SalesInvoiceLineDto extends SalesLineDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  soItemId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  dlnItemId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'LOT-001', description: 'Only for a line with no receipt / delivery: the lot that goes into / out of stock' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  lotNumber?: string | null;
}

export class CreateSalesInvoiceDto {
  @ApiProperty()
  @IsUUID('4')
  customerId!: string;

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
  salesOrderId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  deliveryNoteId?: string | null;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  postingDate!: string;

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

  @ApiPropertyOptional({
    enum: ['SALES', 'JOBWORK'],
    description: 'Invoice number series: own sales or job work (majuri). Default SALES',
  })
  @IsOptional()
  @IsIn(['SALES', 'JOBWORK'])
  series?: 'SALES' | 'JOBWORK';

  @ApiProperty({ type: [SalesInvoiceLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SalesInvoiceLineDto)
  items!: SalesInvoiceLineDto[];
}

export class CreditNoteLineDto {
  @ApiProperty()
  @IsUUID('4')
  siItemId!: string;

  @ApiProperty({ example: 5 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;

  @ApiPropertyOptional({
    example: 5,
    description:
      'How much of qty is goods that physically came back from the customer. That part goes back into your stock when the note is submitted. Only for an invoice made from a delivery note.',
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

export class CreateCreditNoteDto {
  @ApiProperty()
  @IsUUID('4')
  salesInvoiceId!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsDateString()
  postingDate!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Goods returned' })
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

  @ApiProperty({ type: [CreditNoteLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreditNoteLineDto)
  items!: CreditNoteLineDto[];
}

export class CustomerPaymentAllocationLineDto {
  @ApiProperty()
  @IsUUID('4')
  salesInvoiceId!: string;

  @ApiProperty({
    example: 10000,
    description:
      'A minus amount uses credit held on that document. 0 only for TDS on an invoice that an advance on this receipt settles',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  allocatedAmount!: number;

  @ApiPropertyOptional({
    example: 100,
    description:
      'TDS the customer deducted on this invoice. Settles the invoice but is not cash received: ' +
      'it is booked as TDS receivable (match it with Form 26AS).',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  tdsAmount?: number;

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

export class CustomerAdvanceUseDto {
  @ApiProperty({ description: 'The earlier receipt / payment that holds the advance' })
  @IsUUID('4')
  advanceId!: string;

  @ApiProperty()
  @IsUUID('4')
  salesInvoiceId!: string;

  @ApiProperty({ example: 5000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;
}

export class CreateCustomerPaymentDto {
  @ApiProperty()
  @IsUUID('4')
  customerId!: string;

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

  @ApiProperty({
    example: 10000,
    description: 'Cash actually received (excluding TDS the customer deducted)',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'UTR654321' })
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

  @ApiProperty({ type: [CustomerPaymentAllocationLineDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CustomerPaymentAllocationLineDto)
  allocations!: CustomerPaymentAllocationLineDto[];

  @ApiPropertyOptional({ type: [CustomerAdvanceUseDto], description: 'Earlier advances set against bills' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomerAdvanceUseDto)
  advanceUses?: CustomerAdvanceUseDto[];

  @ApiPropertyOptional({ description: 'An advance brought from the old software: no money moves' })
  @IsOptional()
  @IsBoolean()
  isOpening?: boolean;

  @ApiPropertyOptional({
    example: 18,
    description: 'For an advance for a service (such as job work): the GST rate, taken as inside the amount',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(40)
  advanceGstRate?: number;
}


export class PostInvoiceStockDto {
  @ApiProperty({ description: 'The warehouse the goods went into / came out of' })
  @IsUUID('4')
  warehouseId!: string;
}
