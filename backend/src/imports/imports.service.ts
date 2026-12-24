import { HttpStatus, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { DryRun } from '../common/dry-run.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { RequestContext } from '../auth/auth.service.js';
import { CreateCustomerDto } from '../customers/dto/customers.dto.js';
import { CustomersService } from '../customers/customers.service.js';
import { CreateItemDto } from '../items/dto/items.dto.js';
import { ItemsService } from '../items/items.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSupplierDto } from '../suppliers/dto/suppliers.dto.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { COLUMNS, STATES, type Column, type ImportKind } from './columns.js';
import { readRows, sampleFile, type SheetRow } from './sheet.js';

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
  ) {}

  async sample(kind: ImportKind): Promise<Buffer> {
    const names = async (listType: string) =>
      [...(await this.list(listType)).values()].map((v) => v.split('\u0000')[1]!);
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
    const build = await this.builder(kind);
    const seen = new Set<string>();
    const rows: ImportRow[] = [];
    for (const line of sheet) {
      const errors = await this.tryRow(kind, line, columns, seen, build, save, actorId, ctx);
      rows.push({
        row: line.row,
        name: line.values.name ?? '',
        values: Object.fromEntries(columns.map((c) => [c.header, line.values[c.key] ?? ''])),
        errors,
      });
    }
    const failed = rows.filter((r) => r.errors.length).length;
    return {
      saved: save,
      total: rows.length,
      ok: rows.length - failed,
      failed,
      headers: columns.map((c) => c.header),
      rows,
    };
  }

  private async tryRow(
    kind: ImportKind,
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

    const keys = [`name:${low(v.name!)}`, ...(v.code ? [`code:${low(v.code)}`] : [])];
    if (keys.some((k) => seen.has(k))) return ['The same name or code is on an earlier row'];

    const Dto =
      kind === 'customers' ? CreateCustomerDto : kind === 'suppliers' ? CreateSupplierDto : CreateItemDto;
    const dto = plainToInstance(Dto as new () => object, plain);
    const invalid = await validate(dto, { whitelist: true });
    if (invalid.length) return messages(invalid);

    try {
      const opts = { dryRun: !save };
      if (kind === 'customers')
        await this.customers.create(actorId, dto as CreateCustomerDto, ctx, opts);
      else if (kind === 'suppliers')
        await this.suppliers.create(actorId, dto as CreateSupplierDto, ctx, opts);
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
  private async builder(kind: ImportKind) {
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
