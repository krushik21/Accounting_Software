import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

/** Pick-lists: only one customer's or supplier's documents. */
export class PartyFilterQuery {
  @ApiPropertyOptional({ description: 'Only this customer or supplier' })
  @IsOptional()
  @IsUUID('4')
  partyId?: string;
}

/** Statuses a list can be filtered on (DELETED is never shown). */
export const DOC_FILTER_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'PARTIALLY_RECEIVED',
  'PARTIALLY_DELIVERED',
  'CLOSED',
  'RECEIVED',
  'DELIVERED',
  'CANCELLED',
] as const;

/** Which of those each kind of document really has (asking for another matches nothing). */
const STATUSES_OF = {
  doc: ['DRAFT', 'SUBMITTED', 'CANCELLED'],
  purchaseOrder: ['DRAFT', 'SUBMITTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'],
  salesOrder: ['DRAFT', 'SUBMITTED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CLOSED', 'CANCELLED'],
} as const;

/** One page of a document list: `?page=2&pageSize=20&search=SINV&status=SUBMITTED`. */
export class DocPageQuery {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ApiPropertyOptional({ description: 'Part of the number, the bill number or the party name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: DOC_FILTER_STATUSES })
  @IsOptional()
  @IsIn(DOC_FILTER_STATUSES)
  status?: string;
}

export interface DocPage<T> {
  docs: T[];
  total: number;
  page: number;
  pageSize: number;
}

export function pageWindow(q: DocPageQuery) {
  const page = q.page ?? 1;
  const pageSize = q.pageSize ?? 20;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/**
 * The `where` for a page: hides deleted drafts, applies the status filter and a search over the
 * number, the party's name and (purchase invoices) the supplier's bill number.
 */
export function pageWhere<W>(
  q: DocPageQuery,
  party: 'customer' | 'supplier',
  opts: { billNo?: boolean; kind?: keyof typeof STATUSES_OF } = {},
): W {
  const s = q.search?.trim();
  const like = { contains: s, mode: 'insensitive' as const };
  const valid: readonly string[] = STATUSES_OF[opts.kind ?? 'doc'];
  return {
    status: q.status ? (valid.includes(q.status) ? q.status : { in: [] }) : { not: 'DELETED' },
    ...(s
      ? {
          OR: [
            { code: like },
            { [party]: { name: like } },
            ...(opts.billNo ? [{ billNo: like }] : []),
          ],
        }
      : {}),
  } as W;
}
