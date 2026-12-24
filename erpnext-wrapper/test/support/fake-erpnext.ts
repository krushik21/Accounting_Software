import { ErrorCode, WrapperError } from '../../src/common/error-codes.js';

type Doc = Record<string, unknown> & { name: string };

/** In-memory stand-in for ErpNextClient's document methods. Records every write. */
export class FakeErpNext {
  docs = FakeErpNext.freshDocs();

  // ERPNext always has the Global Defaults single doc.
  private static freshDocs() {
    return new Map<string, Map<string, Doc>>([
      ['Global Defaults', new Map([['Global Defaults', { name: 'Global Defaults' } as Doc]])],
    ]);
  }

  /** Back to an empty, already set-up site. */
  reset() {
    this.docs = FakeErpNext.freshDocs();
    this.writes = [];
    this.failOn = undefined;
    this.setupComplete = true;
  }
  writes: string[] = [];
  failOn?: string; // e.g. 'insert:Fiscal Year'
  private seq = 0;

  private table(doctype: string) {
    if (!this.docs.has(doctype)) this.docs.set(doctype, new Map());
    return this.docs.get(doctype)!;
  }

  private maybeFail(op: string) {
    if (this.failOn === op)
      throw new WrapperError(ErrorCode.ENGINE_UNAVAILABLE, 'ERPNext is unreachable', 502, true);
  }

  async ping() {
    return true;
  }
  async getLoggedUser() {
    return 'wrapper@test';
  }

  setupComplete = true;
  setupArgs?: Record<string, unknown>;

  async isSetupComplete() {
    return this.setupComplete;
  }

  /** Mimics ERPNext's setup wizard: fiscal year + company, once. */
  async completeSetupWizard(args: Record<string, unknown>) {
    this.maybeFail('setup');
    if (this.setupComplete) return;
    this.setupArgs = args;
    const fyName = `${String(args.fy_start_date).slice(0, 4)}-${String(args.fy_end_date).slice(0, 4)}`;
    this.table('Fiscal Year').set(fyName, { name: fyName, year: fyName });
    const company = String(args.company_name);
    this.table('Company').set(company, {
      name: company,
      company_name: company,
      abbr: args.company_abbr,
    });
    Object.assign(this.table('Global Defaults').get('Global Defaults')!, {
      default_company: company,
      default_currency: args.currency,
    });
    this.writes.push(`setup:${company}`);
    this.setupComplete = true;
  }

  async getDoc<T>(doctype: string, name: string): Promise<T | null> {
    return (this.table(doctype).get(name) as T) ?? null;
  }

  async listDocs<T>(
    doctype: string,
    opts: { filters?: unknown[]; limit?: number; start?: number; orderBy?: string } = {},
  ): Promise<T[]> {
    const filters = (opts.filters ?? []).map((f) => f as unknown[]);
    const linkName = filters.find((f) => f[1] === 'link_name')?.[3];
    // Plain [field, '=', value] filters on the document itself.
    const plain = filters.filter((f) => f.length === 3 && f[1] === '=');
    return [...this.table(doctype).values()]
      .filter(
        (d) =>
          (linkName === undefined ||
            (d.links as { link_name: string }[] | undefined)?.some(
              (l) => l.link_name === linkName,
            )) &&
          plain.every((f) => (d[f[0] as string] ?? 0) === f[2]) &&
          filters
            .filter((f) => f.length === 3 && f[1] === 'like')
            .every((f) => String(d[f[0] as string] ?? '').includes(String(f[2]).replace(/%/g, ''))) &&
          filters
            .filter((f) => f.length === 3 && f[1] === '!=')
            .every((f) => (d[f[0] as string] ?? 0) !== f[2]),
      )
      .sort((a, b) => (opts.orderBy ? a.name.localeCompare(b.name) : 0))
      .slice(opts.start ?? 0, (opts.start ?? 0) + (opts.limit ?? 1_000_000)) as T[];
  }

  async insertDoc<T>(doctype: string, doc: Record<string, unknown>): Promise<T> {
    this.maybeFail(`insert:${doctype}`);
    const name = this.nameFor(doctype, doc);
    if (this.table(doctype).has(name))
      throw new WrapperError(ErrorCode.CONFLICT_STATE, 'duplicate', 409);
    const saved = { ...doc, name };
    this.table(doctype).set(name, saved);
    this.writes.push(`insert:${doctype}:${name}`);
    return saved as unknown as T;
  }

  /** ERPNext's naming rules for the doctypes the Wrapper creates. */
  private nameFor(doctype: string, doc: Record<string, unknown>): string {
    switch (doctype) {
      case 'Bank':
        return String(doc.bank_name);
      case 'Account': {
        const abbr = (this.table('Company').get(String(doc.company)) as { abbr?: string })?.abbr;
        return `${String(doc.account_name)} - ${abbr}`;
      }
      case 'Bank Account':
        return `${String(doc.account_name)} - ${String(doc.bank)}`;
      case 'Payment Term':
        return String(doc.payment_term_name);
      case 'Payment Terms Template':
        return String(doc.template_name);
      case 'Mode of Payment':
        return String(doc.mode_of_payment);
      case 'UOM':
        return String(doc.uom_name);
      case 'Customer Group':
        return String(doc.customer_group_name);
      case 'Supplier Group':
        return String(doc.supplier_group_name);
      case 'Item Group':
        return String(doc.item_group_name);
      case 'Territory':
        return String(doc.territory_name);
      case 'Item':
        return String(doc.item_code);
      case 'Item Attribute':
        return String(doc.attribute_name);
      case 'GST HSN Code':
        return String(doc.hsn_code);
      case 'Terms and Conditions':
        return String(doc.title);
      case 'Supplier':
        return String(doc.supplier_name);
      case 'Customer':
        return String(doc.customer_name);
      case 'Purchase Invoice':
      case 'Sales Invoice':
      case 'Payment Entry':
        return `${doctype}-${++this.seq}`;
      default:
        return String(doc.company_name ?? doc.year ?? `${doctype}-${++this.seq}`);
    }
  }

  async renameAccount(name: string, accountName: string): Promise<string> {
    const cur = this.table('Account').get(name);
    if (!cur) throw new WrapperError(ErrorCode.NOT_FOUND, 'not found', 404);
    const abbr = name.slice(name.lastIndexOf(' - ') + 3);
    const next = `${accountName} - ${abbr}`;
    this.table('Account').delete(name);
    this.table('Account').set(next, { ...cur, name: next, account_name: accountName });
    // ERPNext updates every link; the fake does it for the links the Wrapper sets.
    for (const ba of this.table('Bank Account').values())
      if (ba.account === name) ba.account = next;
    for (const c of this.table('Company').values())
      if (c.default_bank_account === name) c.default_bank_account = next;
    this.writes.push(`rename:Account:${name}->${next}`);
    return next;
  }

  async renameDoc(doctype: string, oldName: string, newName: string): Promise<string> {
    const cur = this.table(doctype).get(oldName);
    if (!cur) throw new WrapperError(ErrorCode.NOT_FOUND, 'not found', 404);
    this.table(doctype).delete(oldName);
    this.table(doctype).set(newName, { ...cur, name: newName });
    this.writes.push(`rename:${doctype}:${oldName}->${newName}`);
    return newName;
  }

  async updateDoc<T>(doctype: string, name: string, patch: Record<string, unknown>): Promise<T> {
    this.maybeFail(`update:${doctype}`);
    const cur = this.table(doctype).get(name);
    if (!cur) throw new WrapperError(ErrorCode.NOT_FOUND, 'not found', 404);
    Object.assign(cur, patch);
    this.writes.push(`update:${doctype}:${name}`);
    return cur as unknown as T;
  }

  async deleteDoc(doctype: string, name: string): Promise<void> {
    this.maybeFail(`delete:${doctype}`);
    if (!this.table(doctype).delete(name)) throw new WrapperError(ErrorCode.NOT_FOUND, 'not found', 404);
    this.writes.push(`delete:${doctype}:${name}`);
  }
}
