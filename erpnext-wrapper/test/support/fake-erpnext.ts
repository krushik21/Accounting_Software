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

  async listDocs<T>(doctype: string, opts: { filters?: unknown[] } = {}): Promise<T[]> {
    const linkName = (opts.filters ?? [])
      .map((f) => f as unknown[])
      .find((f) => f[1] === 'link_name')?.[3];
    return [...this.table(doctype).values()].filter((d) =>
      linkName === undefined
        ? true
        : (d.links as { link_name: string }[] | undefined)?.some((l) => l.link_name === linkName),
    ) as T[];
  }

  async insertDoc<T>(doctype: string, doc: Record<string, unknown>): Promise<T> {
    this.maybeFail(`insert:${doctype}`);
    const name = String(doc.company_name ?? doc.year ?? `${doctype}-${++this.seq}`);
    if (this.table(doctype).has(name))
      throw new WrapperError(ErrorCode.CONFLICT_STATE, 'duplicate', 409);
    const saved = { ...doc, name };
    this.table(doctype).set(name, saved);
    this.writes.push(`insert:${doctype}:${name}`);
    return saved as unknown as T;
  }

  async updateDoc<T>(doctype: string, name: string, patch: Record<string, unknown>): Promise<T> {
    this.maybeFail(`update:${doctype}`);
    const cur = this.table(doctype).get(name);
    if (!cur) throw new WrapperError(ErrorCode.NOT_FOUND, 'not found', 404);
    Object.assign(cur, patch);
    this.writes.push(`update:${doctype}:${name}`);
    return cur as unknown as T;
  }
}
