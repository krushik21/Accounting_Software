import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { ErpNextClient } from './erpnext.client.js';

/** An unpaid bill from the company's old books: one amount, no items and no tax. */
export class OpeningBillDto {
  @ApiProperty({ example: 40000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: '2026-03-12' })
  @IsString()
  dueDate!: string;

  @ApiPropertyOptional({ description: 'The bill number in the old books' })
  @IsOptional()
  @IsString()
  reference?: string;
}

/** The April to March year a date falls in. */
export function financialYear(date: string) {
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) >= 4 ? 0 : 1);
  return {
    name: `${year}-${year + 1}`,
    start: `${year}-04-01`,
    end: `${year + 1}-03-31`,
  };
}

/** Old bills may be from a year the books were not set up for; ERPNext refuses those dates. */
export async function ensureFiscalYear(
  erp: Pick<ErpNextClient, 'listDocs' | 'insertDoc'>,
  date: string,
): Promise<void> {
  const found = await erp.listDocs('Fiscal Year', {
    filters: [
      ['year_start_date', '<=', date],
      ['year_end_date', '>=', date],
    ],
  });
  if (found.length) return;
  const fy = financialYear(date);
  await erp.insertDoc('Fiscal Year', {
    year: fy.name,
    year_start_date: fy.start,
    year_end_date: fy.end,
  });
}

/** The account every opening entry is balanced against (not an income or expense account). */
export async function temporaryAccount(
  erp: Pick<ErpNextClient, 'listDocs'>,
  company: string,
): Promise<string> {
  const [account] = await erp.listDocs<{ name: string }>('Account', {
    filters: [
      ['company', '=', company],
      ['account_type', '=', 'Temporary'],
      ['is_group', '=', 0],
    ],
  });
  if (!account) {
    throw new WrapperError(
      ErrorCode.ENGINE_VALIDATION_ERROR,
      'The books have no "Temporary Opening" account for opening entries',
      422,
    );
  }
  return account.name;
}

/** What an opening sales or purchase bill has that a normal one does not. */
export function openingBillFields(
  bill: OpeningBillDto,
  postingDate: string,
  account: string,
  side: 'income_account' | 'expense_account',
) {
  return {
    posting_date: postingDate,
    set_posting_time: 1,
    due_date: bill.dueDate,
    is_opening: 'Yes',
    update_stock: 0,
    disable_rounded_total: 1,
    currency: 'INR',
    conversion_rate: 1,
    items: [
      {
        item_name: 'Opening balance',
        description: 'Opening balance',
        qty: 1,
        uom: 'Nos',
        rate: bill.amount,
        [side]: account,
      },
    ],
  };
}
