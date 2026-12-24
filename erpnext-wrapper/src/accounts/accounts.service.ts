import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { AccountRefDto, DisableAccountDto, NewAccountDto } from './accounts.dto.js';

export interface Account {
  name: string;
  label: string;
  parent: string;
  isGroup: boolean;
  rootType: string;
  accountType: string;
  disabled: boolean;
}

interface ErpAccount {
  name: string;
  account_name: string;
  company: string;
  parent_account?: string | null;
  is_group: 0 | 1;
  root_type: string;
  account_type?: string | null;
  disabled: 0 | 1;
}

const FIELDS = [
  'name',
  'account_name',
  'company',
  'parent_account',
  'is_group',
  'root_type',
  'account_type',
  'disabled',
];

/** Groups whose ledgers the app makes elsewhere (bank accounts, stock), so not by hand here. */
const MADE_ELSEWHERE: Record<string, string> = {
  Bank: 'Add bank accounts in Company Settings, not here.',
  Stock: 'Stock accounts are managed by the app.',
};

const toAccount = (a: ErpAccount): Account => ({
  name: a.name,
  label: a.account_name,
  parent: a.parent_account ?? '',
  isGroup: a.is_group === 1,
  rootType: a.root_type,
  accountType: a.account_type ?? '',
  disabled: a.disabled === 1,
});

const refuse = (message: string) =>
  new WrapperError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);

/** The company's chart of accounts. ERPNext is the only list; nothing is copied here. */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  async list(tenantId: string): Promise<{ accounts: Account[] }> {
    const { erpCompany } = await requireActiveTenant(this.prisma, tenantId);
    const rows = await this.erp.listDocs<ErpAccount>('Account', {
      filters: [['company', '=', erpCompany]],
      fields: FIELDS,
      limit: 2000,
      orderBy: 'lft asc',
    });
    return { accounts: rows.map(toAccount) };
  }

  async create(tenantId: string, dto: NewAccountDto): Promise<Account> {
    const { erpCompany } = await requireActiveTenant(this.prisma, tenantId);
    const parent = await this.own(erpCompany, dto.parent);
    if (parent.is_group !== 1)
      throw refuse(`"${parent.account_name}" is an account, not a group. Make it a group first.`);
    const elsewhere = MADE_ELSEWHERE[parent.account_type ?? ''];
    if (elsewhere) throw refuse(elsewhere);
    const name = dto.name.trim();
    const [same] = await this.erp.listDocs<ErpAccount>('Account', {
      filters: [
        ['company', '=', erpCompany],
        ['account_name', '=', name],
      ],
      limit: 1,
    });
    if (same)
      throw new WrapperError(
        ErrorCode.DUPLICATE,
        `An account or group called "${name}" already exists`,
        HttpStatus.CONFLICT,
      );
    const doc = await this.erp.insertDoc<ErpAccount>('Account', {
      company: erpCompany,
      account_name: name,
      parent_account: parent.name,
      is_group: dto.isGroup ? 1 : 0,
      // A new cash box must count as cash, for payments and reports.
      ...(parent.account_type === 'Cash' ? { account_type: 'Cash' } : {}),
    });
    return toAccount(doc);
  }

  async makeGroup(tenantId: string, dto: AccountRefDto): Promise<Account> {
    const { erpCompany } = await requireActiveTenant(this.prisma, tenantId);
    const account = await this.own(erpCompany, dto.account);
    if (account.is_group === 1) return toAccount(account);
    await this.assertNotUsedByApp(account);
    const [posted] = await this.erp.listDocs('GL Entry', {
      filters: [['account', '=', account.name]],
      limit: 1,
    });
    if (posted)
      throw refuse(`"${account.account_name}" already has entries, so it cannot become a group.`);
    await this.erp.runDocMethod('Account', account.name, 'convert_ledger_to_group');
    return { ...toAccount(account), isGroup: true };
  }

  async setDisabled(tenantId: string, dto: DisableAccountDto): Promise<Account> {
    const { erpCompany } = await requireActiveTenant(this.prisma, tenantId);
    const account = await this.own(erpCompany, dto.account);
    if (dto.disabled) {
      if (account.is_group === 1) throw refuse('Only accounts can be disabled, not groups.');
      await this.assertNotUsedByApp(account);
      if (Math.abs(await this.balance(account.name)) >= 0.005)
        throw refuse(`"${account.account_name}" still has a balance, so it cannot be disabled.`);
    }
    await this.erp.updateDoc('Account', account.name, { disabled: dto.disabled ? 1 : 0 });
    return { ...toAccount(account), disabled: dto.disabled };
  }

  /** Debits minus credits of one ledger, from its posted entries. */
  private async balance(account: string): Promise<number> {
    const lines = await this.erp.listDocs<{ debit: number; credit: number }>('GL Entry', {
      filters: [
        ['account', '=', account],
        ['is_cancelled', '=', 0],
      ],
      fields: ['debit', 'credit'],
      limit: 0, // 0 = every line
    });
    return lines.reduce((sum, l) => sum + l.debit - l.credit, 0);
  }

  /** Never touch another company's account: several companies can share one ERPNext site. */
  private async own(erpCompany: string, name: string): Promise<ErpAccount> {
    const doc = await this.erp.getDoc<ErpAccount>('Account', name);
    if (!doc || doc.company !== erpCompany)
      throw new WrapperError(ErrorCode.NOT_FOUND, `Account not found: ${name}`, HttpStatus.NOT_FOUND);
    return doc;
  }

  /** Accounts with a type (tax, bank, cash…) or set as a company default are posted to by the app. */
  private async assertNotUsedByApp(account: ErpAccount): Promise<void> {
    const company = await this.erp.getDoc<Record<string, unknown>>('Company', account.company);
    if (account.account_type || Object.values(company ?? {}).includes(account.name))
      throw refuse(`"${account.account_name}" is used by the software itself, so it cannot be changed.`);
  }
}
