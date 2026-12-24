import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { AccountsService, type Account } from '../accounts/accounts.service.js';
import { DryRun } from '../common/dry-run.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { RequestContext } from '../auth/auth.service.js';
import { CreateCustomerDto } from '../customers/dto/customers.dto.js';
import { CustomersService } from '../customers/customers.service.js';
import { CreateItemDto } from '../items/dto/items.dto.js';
import { ItemsService } from '../items/items.service.js';
import { CreateJournalDto } from '../journals/dto/journals.dto.js';
import { totals } from '../journals/journal-rules.js';
import { JournalsService } from '../journals/journals.service.js';
import { OpeningPayableDto, OpeningReceivableDto, OpeningStockDto } from '../opening/dto/opening.dto.js';
import { OpeningService } from '../opening/opening.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSupplierDto } from '../suppliers/dto/suppliers.dto.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { journalGroups, signature, type JournalGroup } from './journal-rows.js';
import { COLUMNS, STATES, type Column, type ImportKind } from './columns.js';
import { isoDate, readRows, sampleFile, type SheetRow } from './sheet.js';

export interface ImportRow {
  row: number;
  name: string;
  /** As typed, keyed by column header, so failed rows can be downloaded, fixed and uploaded again. */
  values: Record<string, string>;
  errors: string[];
}

export interface ImportResult {
  saved: boolean;
  total: number;
  ok: number;
  failed: number;
  headers: string[];
  rows: ImportRow[];
}

type Values = Record<string, string>;
type Lookup = Map<string, string>;

const low = (s: string) => s.trim().toLowerCase();

const GST_WORDS: Record<string, string> = {
  registered: 'REGISTERED_REGULAR',
  regular: 'REGISTERED_REGULAR',
  composition: 'REGISTERED_COMPOSITION',
  unregistered: 'UNREGISTERED',
  sez: 'SEZ',
  overseas: 'OVERSEAS',
};

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly suppliers: SuppliersService,
    private readonly items: ItemsService,
    private readonly opening: OpeningService,
    private readonly accounts: AccountsService,
    private readonly journals: JournalsService,
  ) {}

  async sample(kind: ImportKind): Promise<Buffer> {
    const names = async (listType: string) =>
      [...(await this.list(listType)).values()].map((v) => v.split('\u0000')[1]!);
    if (kind === 'journals') {
      const { accounts } = await this.accounts.list('imports');
      const usable = accounts.filter(
        (a) =>
          !a.isGroup && !a.disabled && !['Receivable', 'Payable', 'Temporary'].includes(a.accountType),
      );
      return sampleFile(COLUMNS[kind], [{ title: 'Account', values: usable.map((a) => a.label) }]);
    }
    if (kind === 'opening-receivables' || kind === 'opening-payables') {
      const parties =
        kind === 'opening-receivables'
          ? await this.prisma.customer.findMany({ where: { isActive: true }, select: { name: true }, orderBy: { name: 'asc' } })
          : await this.prisma.supplier.findMany({ where: { isActive: true }, select: { name: true }, orderBy: { name: 'asc' } });
      const title = kind === 'opening-receivables' ? 'Customer' : 'Supplier';
      return sampleFile(COLUMNS[kind], [{ title, values: parties.map((p) => p.name) }]);
    }
    if (kind === 'opening-stock') {
      const goods = await this.prisma.item.findMany({
        where: { isActive: true, itemType: 'GOODS', hasVariants: false },
        select: { itemName: true },
        orderBy: { itemName: 'asc' },
      });
      return sampleFile(COLUMNS[kind], [
        { title: 'Item', values: goods.map((i) => i.itemName) },
        { title: 'Warehouse', values: await names('WAREHOUSE') },
      ]);
    }
    const states = { title: 'State', values: Object.entries(STATES).map(([c, n]) => `${n} (${c})`) };
    const allowed =
      kind === 'customers'
        ? [
            { title: 'Customer group', values: await names('CUSTOMER_GROUP') },
            { title: 'Territory', values: await names('TERRITORY') },
            states,
          ]
        : kind === 'suppliers'
          ? [{ title: 'Supplier group', values: await names('SUPPLIER_GROUP') }, states]
          : [
              { title: 'Item group', values: await names('ITEM_GROUP') },
              { title: 'Unit', values: await names('UOM') },
              { title: 'HSN code', values: (await this.hsnCodes()).map((h) => h.code) },
            ];
    return sampleFile(COLUMNS[kind], allowed);
  }

  /**
   * Checks every row, and with `save` keeps the good ones. Each row goes through the same save as a
   * record typed on screen, so it is checked the same way and sent to accounting the same way.
   */
  async run(
    kind: ImportKind,
    file: { originalname: string; buffer: Buffer },
    save: boolean,
    actorId: string,
    ctx: RequestContext,
  ): Promise<ImportResult> {
    const columns = COLUMNS[kind];
    const sheet = await readRows(file, columns);
    if (kind === 'journals') return this.runJournals(sheet, save, actorId, ctx);
    const build = await this.builder(kind);
    const seen = new Set<string>();
    const rows: ImportRow[] = [];
    for (const line of sheet) {
      const errors = await this.tryRow(kind, line, columns, seen, build, save, actorId, ctx);
      rows.push(toRow(line, columns, errors));
    }
    return result(save, columns, rows);
  }

  /** Journal entries are several rows each: an entry is saved whole or not at all. */
  private async runJournals(
    sheet: SheetRow[],
    save: boolean,
    actorId: string,
    ctx: RequestContext,
  ): Promise<ImportResult> {
    const columns = COLUMNS.journals;
    const { accounts } = await this.accounts.list(ctx.correlationId ?? 'imports');
    const groups = journalGroups(sheet, accounts);
    const existing = await this.savedJournals(groups, accounts);
    const errors = new Map<number, string[]>();
    for (const group of groups) {
      if (!group.rowErrors.size && !group.errors.length)
        group.errors.push(...(await this.tryJournal(group, accounts, existing, save, actorId, ctx)));
      const firstBad = [...group.rowErrors.keys()][0];
      for (const line of group.rows) {
        const own = [...(group.rowErrors.get(line.row) ?? []), ...group.errors];
        errors.set(
          line.row,
          own.length || firstBad === undefined
            ? own
            : [`Left out because row ${firstBad} of this entry has an error`],
        );
      }
    }
    return result(
      save,
      columns,
      sheet.map((line) => toRow(line, columns, errors.get(line.row) ?? [])),
    );
  }

  private async tryJournal(
    group: JournalGroup,
    accounts: Account[],
    existing: Map<string, string>,
    save: boolean,
    actorId: string,
    ctx: RequestContext,
  ): Promise<string[]> {
    const dto = plainToInstance(CreateJournalDto, { clientRequestId: randomUUID(), ...group.entry });
    const invalid = await validate(dto, { whitelist: true });
    if (invalid.length) return messages(invalid);
    const same = existing.get(signature(group.entry, accounts));
    if (same) return [`The same entry is already saved as ${same}`];
    if (group.entry.kind !== 'OPENING' && !totals(group.entry.lines).balanced) {
      const { debit, credit } = totals(group.entry.lines);
      return [`Debit (${debit.toFixed(2)}) and credit (${credit.toFixed(2)}) must be equal`];
    }
    try {
      await this.journals.create(actorId, dto, ctx, { dryRun: !save, accounts });
    } catch (e) {
      if (!(e instanceof DryRun)) {
        if (!(e instanceof AppError)) throw e;
        return [e.message];
      }
    }
    return [];
  }

  /** Entries already here, so that uploading a file twice does not copy them. */
  private async savedJournals(groups: JournalGroup[], accounts: Account[]) {
    const dates = [...new Set(groups.map((g) => g.entry.postingDate).filter(Boolean))];
    const saved = await this.prisma.journalEntry.findMany({
      where: { status: { in: ['DRAFT', 'SUBMITTED'] }, postingDate: { in: dates.map((d) => new Date(d)) } },
      include: { lines: true },
    });
    return new Map(
      saved.map((e) => [
        signature(
          {
            postingDate: e.postingDate.toISOString().slice(0, 10),
            kind: e.kind,
            narration: e.narration,
            lines: e.lines.map((l) => ({
              account: l.accountName,
              debit: Number(l.debit),
              credit: Number(l.credit),
            })),
          },
          accounts,
        ),
        e.code,
      ]),
    );
  }

  private async tryRow(
    kind: Exclude<ImportKind, 'journals'>,
    line: SheetRow,
    columns: Column[],
    seen: Set<string>,
    build: (v: Values, errors: string[]) => object,
    save: boolean,
    actorId: string,
    ctx: RequestContext,
  ): Promise<string[]> {
    const v = line.values;
    const errors = columns
      .filter((c) => c.required && !v[c.key])
      .map((c) => `${c.header} is empty`);
    const plain = build(v, errors);
    if (errors.length) return errors;

    const bill = kind === 'opening-receivables' || kind === 'opening-payables';
    const stock = kind === 'opening-stock';
    const keys = bill
      ? [`bill:${low(v.name!)}/${low(v.billNo!)}`]
      : stock
        ? [`stock:${[v.name, v.warehouse, v.unit, v.lot].map((x) => low(x ?? '')).join('/')}`]
        : [`name:${low(v.name!)}`, ...(v.code ? [`code:${low(v.code)}`] : [])];
    if (keys.some((k) => seen.has(k)))
      return [
        bill
          ? 'The same bill is on an earlier row'
          : stock
            ? 'The same item and warehouse are on an earlier row'
            : 'The same name or code is on an earlier row',
      ];

    const Dto = {
      customers: CreateCustomerDto,
      suppliers: CreateSupplierDto,
      items: CreateItemDto,
      'opening-receivables': OpeningReceivableDto,
      'opening-payables': OpeningPayableDto,
      'opening-stock': OpeningStockDto,
    }[kind];
    const dto = plainToInstance(Dto as new () => object, plain);
    const invalid = await validate(dto, { whitelist: true });
    if (invalid.length) return messages(invalid);

    try {
      const opts = { dryRun: !save };
      if (kind === 'customers')
        await this.customers.create(actorId, dto as CreateCustomerDto, ctx, opts);
      else if (kind === 'suppliers')
        await this.suppliers.create(actorId, dto as CreateSupplierDto, ctx, opts);
      else if (kind === 'opening-receivables')
        await this.opening.addReceivable(actorId, dto as OpeningReceivableDto, ctx, opts);
      else if (kind === 'opening-payables')
        await this.opening.addPayable(actorId, dto as OpeningPayableDto, ctx, opts);
      else if (kind === 'opening-stock')
        await this.opening.addStock(actorId, dto as OpeningStockDto, ctx, opts);
      else {
        // item names may repeat on screen, but a second upload of the same file must not copy them
        const same = await this.prisma.item.findFirst({
          where: { itemName: { equals: v.name!, mode: 'insensitive' } },
        });
        if (same) return [`An item called "${same.itemName}" already exists (${same.itemCode})`];
        await this.items.create(actorId, dto as CreateItemDto, ctx, opts);
      }
    } catch (e) {
      if (!(e instanceof DryRun)) {
        if (!(e instanceof AppError)) throw e;
        return e.details.length ? e.details.map((d) => d.issue) : [e.message];
      }
    }
    for (const k of keys) seen.add(k);
    return [];
  }

  /** Turns a row's words into what the save expects, noting any word it does not know. */
  private async builder(kind: Exclude<ImportKind, 'journals'>) {
    const pick = (map: Lookup, value: string, what: string, errors: string[]) => {
      if (!value) return undefined;
      const found = map.get(low(value));
      if (!found) errors.push(`${what} "${value}" is not in your list`);
      return found?.split('\u0000')[0];
    };
    const number = (value: string | undefined, what: string, errors: string[]) => {
      if (!value) return undefined;
      const n = Number(value.replace(/[,₹\s]/g, ''));
      if (!Number.isFinite(n)) errors.push(`${what} "${value}" is not a number`);
      return n;
    };
    const word = <T extends string>(
      value: string | undefined,
      words: Record<string, T>,
      fallback: T,
      what: string,
      errors: string[],
    ) => {
      if (!value) return fallback;
      const found = words[low(value)];
      if (!found) errors.push(`${what} "${value}" is not one of: ${Object.keys(words).join(', ')}`);
      return found ?? fallback;
    };

    if (kind === 'opening-receivables' || kind === 'opening-payables') {
      const customer = kind === 'opening-receivables';
      const args = { select: { id: true, name: true } };
      const parties = customer
        ? await this.prisma.customer.findMany(args)
        : await this.prisma.supplier.findMany(args);
      const ids = new Map(parties.map((p) => [low(p.name), p.id]));
      return (v: Values, errors: string[]) => {
        const id = v.name ? ids.get(low(v.name)) : undefined;
        if (v.name && !id)
          errors.push(`${customer ? 'Customer' : 'Supplier'} "${v.name}" is not added yet`);
        const date = (value: string | undefined, what: string) => {
          if (!value) return undefined;
          const iso = isoDate(value);
          if (!iso) errors.push(`${what} "${value}" is not a date (use DD-MM-YYYY)`);
          return iso;
        };
        return clean({
          [customer ? 'customerId' : 'supplierId']: id,
          billNo: v.billNo,
          billDate: date(v.billDate, 'Bill date'),
          dueDate: date(v.dueDate, 'Due date'),
          amount: number(v.amount, 'Unpaid amount', errors),
        });
      };
    }
    if (kind === 'opening-stock') {
      const items = await this.prisma.item.findMany({
        select: { id: true, itemName: true, itemCode: true },
      });
      const ids = new Map(items.flatMap((i) => [[low(i.itemName), i.id], [low(i.itemCode), i.id]]));
      const warehouses = await this.list('WAREHOUSE');
      const units = await this.list('UOM');
      return (v: Values, errors: string[]) => {
        const itemId = v.name ? ids.get(low(v.name)) : undefined;
        if (v.name && !itemId) errors.push(`Item "${v.name}" is not added yet`);
        const asOnDate = v.asOnDate ? isoDate(v.asOnDate) : undefined;
        if (asOnDate === null) errors.push(`As on date "${v.asOnDate}" is not a date (use DD-MM-YYYY)`);
        return clean({
          itemId,
          warehouseId: pick(warehouses, v.warehouse ?? '', 'Warehouse', errors),
          uomId: v.unit ? pick(units, v.unit, 'Unit', errors) : undefined,
          lotNumber: v.lot,
          qty: number(v.qty, 'Quantity', errors),
          rate: number(v.rate, 'Rate', errors),
          asOnDate: asOnDate ?? undefined,
        });
      };
    }
    if (kind === 'items') {
      const groups = await this.list('ITEM_GROUP');
      const units = await this.list('UOM');
      const hsn = new Map((await this.hsnCodes()).map((h) => [h.code, h.id]));
      return (v: Values, errors: string[]) => {
        const hsnCodeId = v.hsn ? hsn.get(v.hsn) : undefined;
        if (v.hsn && !hsnCodeId)
          errors.push(`HSN code "${v.hsn}" is not added yet: add it under HSN codes first`);
        return clean({
          itemName: v.name,
          itemCode: v.code,
          itemType: word(v.type, { goods: 'GOODS', service: 'SERVICE' }, 'GOODS', 'Type', errors),
          itemGroupId: pick(groups, v.group ?? '', 'Item group', errors),
          stockUomId: pick(units, v.unit ?? '', 'Unit', errors),
          hsnCodeId,
          standardSellingRate: number(v.sellingRate, 'Selling rate', errors),
          standardBuyingRate: number(v.buyingRate, 'Buying rate', errors),
          description: v.description,
        });
      };
    }

    const groups = await this.list(kind === 'customers' ? 'CUSTOMER_GROUP' : 'SUPPLIER_GROUP');
    const territories = await this.list('TERRITORY');
    const states = new Map<string, string>(
      Object.entries(STATES).flatMap(([code, name]) => [
        [low(name), code],
        [code, code],
        [low(`${name} (${code})`), code],
      ]),
    );
    return (v: Values, errors: string[]) => {
      const gstin = v.gstin?.toUpperCase() || undefined;
      const state = v.state ? states.get(low(v.state)) : undefined;
      if (v.state && !state) errors.push(`State "${v.state}" is not a GST state`);
      if ((v.mobile || v.email) && !v.contact)
        errors.push('Contact name is needed with a mobile or email');
      const [firstName, ...rest] = (v.contact ?? '').split(/\s+/).filter(Boolean);
      const type = word(
        v.type,
        { company: 'COMPANY', individual: 'INDIVIDUAL', partnership: 'PARTNERSHIP' },
        'COMPANY',
        'Type',
        errors,
      );
      return clean({
        name: v.name,
        [kind === 'customers' ? 'customerType' : 'supplierType']: type,
        [kind === 'customers' ? 'customerGroupId' : 'supplierGroupId']: pick(
          groups,
          v.group ?? '',
          'Group',
          errors,
        ),
        ...(kind === 'customers'
          ? {
              territoryId: pick(territories, v.territory ?? '', 'Territory', errors),
              creditLimit: number(v.creditLimit, 'Credit limit', errors),
            }
          : {}),
        gstCategory: word(
          v.gstType,
          GST_WORDS,
          gstin ? 'REGISTERED_REGULAR' : 'UNREGISTERED',
          'GST type',
          errors,
        ),
        gstin,
        pan: v.pan,
        addresses: [
          clean({
            addressType: 'BILLING',
            line1: v.line1,
            line2: v.line2,
            city: v.city,
            stateCode: state,
            pincode: v.pincode,
            gstin,
            isPrimary: true,
          }),
        ],
        contacts: firstName
          ? [
              clean({
                firstName,
                lastName: rest.join(' '),
                mobile: v.mobile,
                email: v.email,
                isPrimary: true,
              }),
            ]
          : undefined,
      });
    };
  }

  /** Active entries of one list by lower-case name, as "id\0name". */
  private async list(listType: string): Promise<Lookup> {
    const rows = await this.prisma.masterListEntry.findMany({
      where: { listType: listType as never, isActive: true },
      orderBy: { name: 'asc' },
    });
    return new Map(rows.map((r) => [low(r.name), `${r.id}\u0000${r.name}`]));
  }

  private hsnCodes() {
    return this.prisma.hsnCode.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } });
  }
}

const toRow = (line: SheetRow, columns: Column[], errors: string[]): ImportRow => ({
  row: line.row,
  name: line.values.name ?? '',
  values: Object.fromEntries(columns.map((c) => [c.header, line.values[c.key] ?? ''])),
  errors,
});

function result(saved: boolean, columns: Column[], rows: ImportRow[]): ImportResult {
  const failed = rows.filter((r) => r.errors.length).length;
  return {
    saved,
    total: rows.length,
    ok: rows.length - failed,
    failed,
    headers: columns.map((c) => c.header),
    rows,
  };
}

/** Drops empty cells, so optional fields count as not given. */
function clean<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(o).filter(([, x]) => x !== undefined && x !== ''),
  ) as Partial<T>;
}

function messages(errors: ValidationError[]): string[] {
  return errors.flatMap((e) => [
    ...Object.values(e.constraints ?? {}),
    ...messages(e.children ?? []),
  ]);
}

export function requireFile(
  file: { originalname: string; buffer: Buffer } | undefined,
): { originalname: string; buffer: Buffer } {
  if (!file)
    throw new AppError(ErrorCode.VALIDATION_FAILED, 'Choose a file', HttpStatus.BAD_REQUEST);
  return file;
}
