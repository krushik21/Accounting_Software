import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { findPosted, withAppRef } from '../erpnext/app-ref.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { ensureFiscalYear } from '../erpnext/opening.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { JournalDto } from './journals.dto.js';

const VOUCHER_TYPE = {
  JOURNAL: 'Journal Entry',
  CONTRA: 'Contra Entry',
  DEPRECIATION: 'Depreciation Entry',
  OPENING: 'Opening Entry',
  GST_PAYMENT: 'Journal Entry',
} as const;

const invalid = (message: string) =>
  new WrapperError(ErrorCode.ENGINE_VALIDATION_ERROR, message, HttpStatus.UNPROCESSABLE_ENTITY);

/** A journal entry of the app, posted or cancelled in the books. */
@Injectable()
export class JournalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  async sync(tenantId: string, dto: JournalDto, appRef: string): Promise<{ erpName: string | null }> {
    const { erpCompany } = await requireActiveTenant(this.prisma, tenantId);

    // the reply to an earlier attempt may have been lost, so look before making one
    const known = dto.erpName || (await findPosted(this.erp, 'Journal Entry', erpCompany, appRef));
    if (known) {
      const cur = await this.erp.getDoc<{ name: string; company: string; docstatus?: 0 | 1 | 2 }>(
        'Journal Entry',
        known,
      );
      if (cur && cur.company === erpCompany) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1)
          await this.erp.updateDoc('Journal Entry', cur.name, { docstatus: 2 });
        return { erpName: cur.name };
      }
    }
    // cancelled before it ever reached the books
    if (dto.status === 'CANCELLED') return { erpName: null };

    const company = await this.erp.getDoc<{ cost_center?: string }>('Company', erpCompany);
    if (!company) throw new Error(`ERPNext Company not found: ${erpCompany}`);
    const accounts = await this.erp.listDocs<{ name: string; root_type: string }>('Account', {
      filters: [
        ['company', '=', erpCompany],
        ['name', 'in', dto.lines.map((l) => l.account)],
      ],
      fields: ['name', 'root_type'],
      limit: 0,
    });
    const roots = new Map(accounts.map((a) => [a.name, a.root_type]));

    // ERPNext refuses income and expense in an opening entry: what a business earned and spent
    // before it moved here goes in as an ordinary entry
    const profitSoFar = dto.lines.some((l) =>
      ['Income', 'Expense'].includes(roots.get(l.account) ?? ''),
    );
    const kind = dto.kind === 'OPENING' && profitSoFar ? 'JOURNAL' : dto.kind;

    await ensureFiscalYear(this.erp, dto.postingDate);
    const doc = await this.erp.insertDoc<{ name: string }>('Journal Entry', {
      voucher_type: VOUCHER_TYPE[kind],
      is_opening: kind === 'OPENING' ? 'Yes' : 'No',
      company: erpCompany,
      posting_date: dto.postingDate,
      user_remark: withAppRef(`${dto.code}: ${dto.narration}`, appRef),
      ...(dto.referenceNo ? { cheque_no: dto.referenceNo } : {}),
      ...(dto.referenceDate ? { cheque_date: dto.referenceDate } : {}),
      ...(dto.reversalOf ? { reversal_of: dto.reversalOf } : {}),
      accounts: dto.lines.map((l) => {
        const root = roots.get(l.account);
        if (!root) throw invalid(`Account not found: ${l.account}`);
        return {
          account: l.account,
          debit_in_account_currency: l.debit,
          credit_in_account_currency: l.credit,
          // ERPNext needs one on every income and expense line
          ...(root === 'Income' || root === 'Expense' ? { cost_center: company.cost_center } : {}),
          ...(l.note ? { user_remark: l.note } : {}),
        };
      }),
    });
    await this.erp.updateDoc('Journal Entry', doc.name, { docstatus: 1 });
    return { erpName: doc.name };
  }
}
