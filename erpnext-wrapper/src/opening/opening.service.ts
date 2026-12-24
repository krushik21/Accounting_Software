import { Injectable } from '@nestjs/common';
import { findPosted, withAppRef } from '../erpnext/app-ref.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { ensureFiscalYear, temporaryAccount } from '../erpnext/opening.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { OpeningBalanceDto } from './opening.dto.js';

/** Opening cash, bank and stock value: a journal entry against the temporary opening account. */
@Injectable()
export class OpeningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  async sync(tenantId: string, dto: OpeningBalanceDto, appRef: string): Promise<{ erpName: string }> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    const co = await this.erp.getDoc<{ name: string; abbr: string; default_cash_account?: string; default_inventory_account?: string }>(
      'Company',
      tenant.erpCompany,
    );
    if (!co) throw new Error(`ERPNext Company not found: ${tenant.erpCompany}`);

    const known = dto.erpName || (await findPosted(this.erp, 'Journal Entry', co.name, appRef));
    if (known) {
      const cur = await this.erp.getDoc<{ name: string; docstatus?: 0 | 1 | 2 }>('Journal Entry', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1)
          await this.erp.updateDoc('Journal Entry', cur.name, { docstatus: 2 });
        return { erpName: cur.name };
      }
    }

    await ensureFiscalYear(this.erp, dto.asOnDate);
    const account = dto.stock
      ? co.default_inventory_account || `Stock In Hand - ${co.abbr}`
      : dto.bankLedger || co.default_cash_account || `Cash - ${co.abbr}`;
    const opening = await temporaryAccount(this.erp, co.name);
    const amount = Math.abs(dto.amount);
    const [debit, credit] = dto.amount > 0 ? [account, opening] : [opening, account];
    const doc = await this.erp.insertDoc<{ name: string }>('Journal Entry', {
      voucher_type: 'Opening Entry',
      company: co.name,
      posting_date: dto.asOnDate,
      is_opening: 'Yes',
      user_remark: withAppRef(`Opening ${dto.stock ? 'stock' : 'balance'} ${dto.code}`, appRef),
      accounts: [
        { account: debit, debit_in_account_currency: amount },
        { account: credit, credit_in_account_currency: amount },
      ],
    });
    await this.erp.updateDoc('Journal Entry', doc.name, { docstatus: 1 });
    return { erpName: doc.name };
  }
}
