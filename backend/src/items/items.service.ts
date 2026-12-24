import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateItemDto,
  CreateVariantsDto,
  ItemUnitDto,
  ListItemsQuery,
  UpdateItemDto,
} from './dto/items.dto.js';
import { fromDb } from './hsn.service.js';
import {
  combinations,
  numericAbbreviation,
  numericValues,
  ratesOn,
  todayIso,
  variantCode,
  variantName,
} from './item-rules.js';
import { ITEM_ENTITY } from './items-sync.handler.js';
import { ItemsSync, conflict, invalid, notFound, type Tx } from './items-common.js';
import { DryRun, type SaveOptions } from '../common/dry-run.js';

type Db = Tx | PrismaService;

const include = {
  itemGroup: true,
  stockUom: true,
  hsnCode: { include: { rates: true } },
  variantOf: true,
  units: { include: { uom: true }, orderBy: { id: 'asc' as const } },
  attributes: { include: { attribute: true }, orderBy: { sortOrder: 'asc' as const } },
  _count: { select: { variants: true } },
} satisfies Prisma.ItemInclude;

type ItemRow = Prisma.ItemGetPayload<{ include: typeof include }>;

/** What the API returns for an item. */
export function itemView(i: ItemRow) {
  const n = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));
  return {
    id: i.id,
    itemCode: i.itemCode,
    itemName: i.itemName,
    description: i.description,
    itemType: i.itemType,
    kind: i.hasVariants ? 'MAIN' : i.variantOfId ? 'VARIANT' : 'PLAIN',
    itemGroup: { id: i.itemGroup.id, name: i.itemGroup.name },
    stockUom: { id: i.stockUom.id, name: i.stockUom.name },
    hsnCode: { id: i.hsnCode.id, code: i.hsnCode.code, description: i.hsnCode.description },
    gstToday: ratesOn(i.hsnCode.rates.map(fromDb), todayIso()),
    canBuy: i.canBuy,
    itcBlocked: i.itcBlocked,
    canSell: i.canSell,
    hasVariants: i.hasVariants,
    variantOf: i.variantOf
      ? { id: i.variantOf.id, itemCode: i.variantOf.itemCode, itemName: i.variantOf.itemName }
      : null,
    variantCount: i._count.variants,
    attributes: i.attributes.map((l) => ({
      attributeId: l.attributeId,
      name: l.attribute.name,
      value: l.value,
    })),
    units: i.units.map((u) => ({
      uomId: u.uomId,
      name: u.uom.name,
      conversionFactor: n(u.conversionFactor),
      isVariable: u.isVariable,
    })),
    trackLots: i.trackLots,
    standardSellingRate: n(i.standardSellingRate),
    standardBuyingRate: n(i.standardBuyingRate),
    isUsed: i.isUsed,
    isActive: i.isActive,
    erpName: i.erpName,
    syncStatus: i.syncStatus,
    syncError: i.syncError,
    createdById: i.createdById,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
  };
}
export type ItemView = ReturnType<typeof itemView>;

/** Fields a variant always takes from its main item (REQ-ITM-004). */
export const INHERITED_FIELDS = [
  'description',
  'itemGroupId',
  'stockUomId',
  'hsnCodeId',
  'canBuy',
  'itcBlocked',
  'canSell',
  'trackLots',
] as const;
/** Fields that lock once the item is used on a document (REQ-ITM-009, owner 2026-12-15). */
const LOCKED_ONCE_USED = ['itemType', 'stockUomId', 'trackLots', 'attributeIds'] as const;
const MAX_VARIANTS_PER_CALL = 500;

/**
 * Items (REQ-ITM-001, 002, 004, 005, 007, 008, 009). Saved here first with a sync job (ADR-007);
 * the worker sends them to accounting as non-stock items (ADR-017).
 */
@Injectable()
export class ItemsService {
  private readonly logger = new Logger('Items');
  constructor(private readonly sync: ItemsSync) {}

  async list(q: ListItemsQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    const where: Prisma.ItemWhereInput = {
      ...(q.search
        ? {
            OR: [
              { itemCode: { contains: q.search, mode: 'insensitive' } },
              { itemName: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(q.itemGroupIds?.length
        ? { itemGroupId: { in: q.itemGroupIds } }
        : q.itemGroupId
          ? { itemGroupId: q.itemGroupId }
          : {}),
      ...(q.itemType ? { itemType: q.itemType as 'GOODS' | 'SERVICE' } : {}),
      ...(q.kind === 'MAIN' ? { hasVariants: true } : {}),
      ...(q.kind === 'VARIANT' ? { variantOfId: { not: null } } : {}),
      ...(q.kind === 'PLAIN' ? { hasVariants: false, variantOfId: null } : {}),
      ...(q.variantOfId ? { variantOfId: q.variantOfId } : {}),
      ...(q.active ? { isActive: q.active === 'true' } : {}),
      ...(q.syncStatus ? { syncStatus: q.syncStatus as 'SUCCESS' } : {}),
    };
    const [rows, total] = await Promise.all([
      this.sync.prisma.item.findMany({
        where,
        include,
        orderBy: { itemCode: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.sync.prisma.item.count({ where }),
    ]);
    return { items: rows.map(itemView), total, page, pageSize };
  }

  async get(id: string): Promise<ItemView> {
    return itemView(await this.load(this.sync.prisma, id));
  }

  async create(actorId: string, dto: CreateItemDto, ctx: RequestContext, opts: SaveOptions = {}): Promise<ItemView> {
    const company = await this.sync.readyCompany();
    const isMain = !!dto.attributeIds?.length;
    const id = await this.sync.write(async (tx) => {
      await this.requireGroup(tx, dto.itemGroupId);
      const stockUomId = await this.resolveStockUom(tx, dto.itemType, dto.stockUomId);
      await this.requireHsn(tx, dto.hsnCodeId, dto.itemType);
      checkServiceRules(dto.itemType, isMain, !!dto.trackLots);
      if (isMain) await this.requireAttributes(tx, dto.attributeIds!);
      const units = await this.checkUnits(tx, dto.units ?? [], stockUomId);
      const itemCode = dto.itemCode || (await this.nextItemCode(tx, company.id));
      const item = await tx.item.create({
        data: {
          companyId: company.id,
          itemCode,
          itemName: dto.itemName,
          description: dto.description || null,
          itemType: dto.itemType,
          itemGroupId: dto.itemGroupId,
          stockUomId,
          hsnCodeId: dto.hsnCodeId,
          canBuy: dto.canBuy ?? true,
          itcBlocked: dto.itcBlocked ?? false,
          canSell: dto.canSell ?? true,
          hasVariants: isMain,
          trackLots: !!dto.trackLots,
          standardSellingRate: dto.standardSellingRate ?? null,
          standardBuyingRate: dto.standardBuyingRate ?? null,
          createdById: actorId,
          units: { create: units },
          attributes: {
            create: (dto.attributeIds ?? []).map((attributeId, i) => ({
              attributeId,
              sortOrder: i,
            })),
          },
        },
      });
      await this.sync.enqueueItem(tx, item.id, actorId, ctx);
      if (opts.dryRun) throw new DryRun();
      return item.id;
    }, 'An item with this code already exists');
    this.logger.log(
      `ITEM_CREATED id=${id} code=${dto.itemCode} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`,
    );
    this.sync.worker.nudge();
    return this.get(id);
  }

  async update(
    actorId: string,
    id: string,
    dto: UpdateItemDto,
    ctx: RequestContext,
  ): Promise<ItemView> {
    await this.sync.write(async (tx) => {
      const cur = await this.load(tx, id);
      const changed = changedFields(cur, dto);
      if (!changed.length) return;

      if (cur.variantOfId) {
        const notOwn = changed.filter(
          (f) => !['standardSellingRate', 'standardBuyingRate'].includes(f),
        );
        if (notOwn.length)
          throw conflict(
            `A variant takes ${notOwn.join(', ')} from its main item ${cur.variantOf!.itemCode}: change it there`,
          );
      }
      const locked = changed.filter((f) => (LOCKED_ONCE_USED as readonly string[]).includes(f));
      if (locked.length && (await this.inUse(tx, cur)))
        throw conflict(
          `This item is already used on documents: ${locked.join(', ')} cannot change. Disable it and create a new item.`,
        );

      const itemType = dto.itemType ?? cur.itemType;
      const trackLots = dto.trackLots ?? cur.trackLots;
      checkServiceRules(itemType, cur.hasVariants, trackLots);
      if (dto.attributeIds !== undefined) {
        if (!cur.hasVariants)
          throw conflict('Only a main item has options: create a new main item instead');
        if (cur._count.variants)
          throw conflict('Variants exist already: the options of this main item cannot change');
        await this.requireAttributes(tx, dto.attributeIds);
        await tx.itemAttributeLink.deleteMany({ where: { itemId: id } });
        await tx.itemAttributeLink.createMany({
          data: dto.attributeIds.map((attributeId, i) => ({
            itemId: id,
            attributeId,
            sortOrder: i,
          })),
        });
      }
      if (dto.itemGroupId !== undefined && dto.itemGroupId !== cur.itemGroupId)
        await this.requireGroup(tx, dto.itemGroupId);
      const stockUomId =
        dto.stockUomId !== undefined || dto.itemType !== undefined
          ? await this.resolveStockUom(tx, itemType, dto.stockUomId ?? cur.stockUomId)
          : cur.stockUomId;
      if (dto.hsnCodeId !== undefined || dto.itemType !== undefined)
        await this.requireHsn(tx, dto.hsnCodeId ?? cur.hsnCodeId, itemType);

      let units:
        { uomId: string; conversionFactor: number | null; isVariable: boolean }[] | undefined;
      if (dto.units !== undefined || stockUomId !== cur.stockUomId)
        units = await this.checkUnits(
          tx,
          dto.units ??
            cur.units.map((u) => ({
              uomId: u.uomId,
              conversionFactor:
                u.conversionFactor === null ? undefined : Number(u.conversionFactor),
              isVariable: u.isVariable,
            })),
          stockUomId,
        );

      const data: Prisma.ItemUncheckedUpdateInput = {
        ...(dto.itemName !== undefined ? { itemName: dto.itemName } : {}),
        ...(dto.description !== undefined ? { description: dto.description || null } : {}),
        ...(dto.itemType !== undefined ? { itemType: dto.itemType } : {}),
        ...(dto.itemGroupId !== undefined ? { itemGroupId: dto.itemGroupId } : {}),
        stockUomId,
        ...(dto.hsnCodeId !== undefined ? { hsnCodeId: dto.hsnCodeId } : {}),
        ...(dto.canBuy !== undefined ? { canBuy: dto.canBuy } : {}),
        ...(dto.itcBlocked !== undefined ? { itcBlocked: dto.itcBlocked } : {}),
        ...(dto.canSell !== undefined ? { canSell: dto.canSell } : {}),
        ...(dto.trackLots !== undefined ? { trackLots: dto.trackLots } : {}),
        ...(dto.standardSellingRate !== undefined
          ? { standardSellingRate: dto.standardSellingRate }
          : {}),
        ...(dto.standardBuyingRate !== undefined
          ? { standardBuyingRate: dto.standardBuyingRate }
          : {}),
      };
      const updated = await tx.item.update({ where: { id }, data });
      if (units) await this.replaceUnits(tx, id, units);
      this.logger.log(
        `ITEM_UPDATED id=${id} code=${cur.itemCode} actor=${actorId} fields=${changed.join(',')} correlationId=${ctx.correlationId ?? '-'}`,
      );
      await this.sync.enqueueItem(tx, id, actorId, ctx);

      // Variants take these from the main item (and their names start with its name).
      if (cur.hasVariants && cur._count.variants) {
        const inherited = {
          description: updated.description,
          itemGroupId: updated.itemGroupId,
          stockUomId: updated.stockUomId,
          hsnCodeId: updated.hsnCodeId,
          canBuy: updated.canBuy,
          itcBlocked: updated.itcBlocked,
          canSell: updated.canSell,
          trackLots: updated.trackLots,
        } satisfies Record<(typeof INHERITED_FIELDS)[number], unknown>;
        const variants = await tx.item.findMany({
          where: { variantOfId: id },
          include: { attributes: { orderBy: { sortOrder: 'asc' } } },
        });
        for (const v of variants) {
          await tx.item.update({
            where: { id: v.id },
            data: {
              ...inherited,
              itemName: variantName(
                updated.itemName,
                v.attributes.map((a) => a.value ?? ''),
              ),
            },
          });
          if (units) await this.replaceUnits(tx, v.id, units);
          await this.sync.enqueueItem(tx, v.id, actorId, ctx);
        }
      }
    });
    this.sync.worker.nudge();
    return this.get(id);
  }

  /** REQ-ITM-004: every combination of the chosen values becomes a variant; existing ones are skipped. */
  async createVariants(actorId: string, id: string, dto: CreateVariantsDto, ctx: RequestContext) {
    const result = await this.sync.write(async (tx) => {
      const main = await this.load(tx, id);
      if (!main.hasVariants)
        throw conflict('This is not a main item: only main items have variants');
      if (!main.isActive) throw conflict('This main item is disabled');

      const wanted = main.attributes.map((l) => l.attributeId);
      const given = dto.options.map((o) => o.attributeId);
      if (given.length !== wanted.length || !wanted.every((a) => given.includes(a)))
        throw invalid(
          'options',
          `choose values for exactly these options: ${main.attributes.map((l) => l.attribute.name).join(', ')}`,
        );

      // Per option (in the main item's order): the chosen values with their short forms.
      const lists: { attributeId: string; value: string; abbr: string }[][] = [];
      for (const link of main.attributes) {
        const attr = await tx.itemAttribute.findUniqueOrThrow({
          where: { id: link.attributeId },
          include: { values: true },
        });
        if (!attr.isActive) throw conflict(`Option ${attr.name} is disabled`);
        const chosen = [
          ...new Set(
            dto.options.find((o) => o.attributeId === attr.id)!.values.map((v) => v.trim()),
          ),
        ];
        const allowed = attr.isNumeric
          ? numericValues(Number(attr.fromRange), Number(attr.toRange), Number(attr.increment))
          : attr.values.map((v) => v.value);
        lists.push(
          chosen.map((value) => {
            const numeric = attr.isNumeric
              ? allowed.find((a) => Number(a) === Number(value))
              : undefined;
            if (attr.isNumeric ? numeric === undefined : !allowed.includes(value))
              throw invalid('options', `"${value}" is not a value of ${attr.name}`);
            const v = numeric ?? value;
            const abbr = attr.isNumeric
              ? numericAbbreviation(v)
              : attr.values.find((x) => x.value === value)!.abbreviation;
            return { attributeId: attr.id, value: v, abbr };
          }),
        );
      }
      const combos = combinations(lists);
      if (combos.length > MAX_VARIANTS_PER_CALL)
        throw invalid(
          'options',
          `${combos.length} combinations: at most ${MAX_VARIANTS_PER_CALL} per call`,
        );

      const existing = await tx.item.findMany({
        where: { variantOfId: id },
        include: { attributes: true },
      });
      const key = (pairs: { attributeId: string; value: string | null }[]) =>
        pairs
          .map((p) => `${p.attributeId}=${p.value}`)
          .sort()
          .join('|');
      const have = new Set(existing.map((v) => key(v.attributes)));

      const created: string[] = [];
      const skipped: string[] = [];
      for (const combo of combos) {
        const code = variantCode(
          main.itemCode,
          combo.map((c) => c.abbr),
        );
        if (have.has(key(combo))) {
          skipped.push(code);
          continue;
        }
        if (code.length > 140)
          throw invalid('options', `variant code ${code} is longer than 140 characters`);
        const taken = await tx.item.findUnique({
          where: { companyId_itemCode: { companyId: main.companyId, itemCode: code } },
        });
        if (taken) throw conflict(`Item code ${code} is already used by another item`);
        const v = await tx.item.create({
          data: {
            companyId: main.companyId,
            itemCode: code,
            itemName: variantName(
              main.itemName,
              combo.map((c) => c.value),
            ),
            description: main.description,
            itemType: 'GOODS',
            itemGroupId: main.itemGroupId,
            stockUomId: main.stockUomId,
            hsnCodeId: main.hsnCodeId,
            canBuy: main.canBuy,
            itcBlocked: main.itcBlocked,
            canSell: main.canSell,
            trackLots: main.trackLots,
            variantOfId: main.id,
            standardSellingRate: dto.standardSellingRate ?? main.standardSellingRate,
            standardBuyingRate: dto.standardBuyingRate ?? main.standardBuyingRate,
            createdById: actorId,
            units: {
              create: main.units.map((u) => ({
                uomId: u.uomId,
                conversionFactor: u.conversionFactor,
                isVariable: u.isVariable,
              })),
            },
            attributes: {
              create: combo.map((c, i) => ({
                attributeId: c.attributeId,
                value: c.value,
                sortOrder: i,
              })),
            },
          },
        });
        await this.sync.enqueueItem(tx, v.id, actorId, ctx);
        created.push(v.id);
      }
      this.logger.log(
        `ITEM_VARIANTS_CREATED main=${main.itemCode} created=${created.length} skipped=${skipped.length} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`,
      );
      return { created, skipped };
    }, 'A variant with this code already exists');
    this.sync.worker.nudge();
    const rows = await this.sync.prisma.item.findMany({
      where: { id: { in: result.created } },
      include,
      orderBy: { itemCode: 'asc' },
    });
    return { created: rows.map(itemView), skipped: result.skipped };
  }

  /** Disable / enable (REQ-ITM-009). Disabling a main item disables its variants. */
  async setActive(
    actorId: string,
    id: string,
    active: boolean,
    ctx: RequestContext,
  ): Promise<ItemView> {
    await this.sync.write(async (tx) => {
      const cur = await this.load(tx, id);
      if (cur.isActive === active) return;
      if (active) {
        if (cur.variantOf && !cur.variantOf.isActive)
          throw conflict(`The main item ${cur.variantOf.itemCode} is disabled: enable it first`);
        if (!cur.itemGroup.isActive)
          throw conflict(`Item group "${cur.itemGroup.name}" is disabled`);
        if (!cur.stockUom.isActive) throw conflict(`Unit "${cur.stockUom.name}" is disabled`);
        if (!cur.hsnCode.isActive) throw conflict(`HSN/SAC ${cur.hsnCode.code} is disabled`);
      }
      await tx.item.update({ where: { id }, data: { isActive: active } });
      await this.sync.enqueueItem(tx, id, actorId, ctx);
      if (!active && cur.hasVariants) {
        const variants = await tx.item.findMany({ where: { variantOfId: id, isActive: true } });
        for (const v of variants) {
          await tx.item.update({ where: { id: v.id }, data: { isActive: false } });
          await this.sync.enqueueItem(tx, v.id, actorId, ctx);
        }
      }
      this.logger.log(
        `ITEM_${active ? 'ENABLED' : 'DISABLED'} id=${id} code=${cur.itemCode} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`,
      );
    });
    this.sync.worker.nudge();
    return this.get(id);
  }

  async retrySync(id: string): Promise<ItemView> {
    await this.get(id);
    await this.sync.retry(ITEM_ENTITY, id);
    return this.get(id);
  }

  // ---------------- helpers ----------------

  private async nextItemCode(db: Db, companyId: string): Promise<string> {
    let seq = (await db.item.count({ where: { companyId } })) + 1;
    while (true) {
      const candidate = `ITEM-${String(seq).padStart(4, '0')}`;
      const exists = await db.item.findFirst({
        where: { companyId, itemCode: candidate },
        select: { id: true },
      });
      if (!exists) return candidate;
      seq += 1;
    }
  }

  private async load(db: Db, id: string): Promise<ItemRow> {
    const i = await db.item.findUnique({ where: { id }, include });
    if (!i) throw notFound('Item');
    return i;
  }

  /** Used on a document (set by the purchase/sales/stock modules); a main item counts as used when a variant is. */
  private async inUse(db: Db, i: ItemRow): Promise<boolean> {
    if (i.isUsed) return true;
    if (!i.hasVariants) return false;
    return (await db.item.count({ where: { variantOfId: i.id, isUsed: true } })) > 0;
  }

  private async requireGroup(db: Db, id: string) {
    const g = await db.masterListEntry.findUnique({ where: { id } });
    if (!g || g.listType !== 'ITEM_GROUP') throw invalid('itemGroupId', 'no such item group');
    if (!g.isActive) throw invalid('itemGroupId', `"${g.name}" is disabled`);
    if (!g.erpName)
      throw conflict(`Item group "${g.name}" is not in accounting yet: wait for its sync`);
  }

  /** Goods need a unit; services default to "Nos" (BRD §6.8). */
  private async resolveStockUom(db: Db, type: 'GOODS' | 'SERVICE', id?: string): Promise<string> {
    if (!id) {
      if (type === 'GOODS')
        throw invalid('stockUomId', 'goods need the unit their stock is counted in');
      const nos = await db.masterListEntry.findFirst({ where: { listType: 'UOM', name: 'Nos' } });
      if (!nos)
        throw invalid('stockUomId', 'choose a unit (the default "Nos" is not in the unit list)');
      id = nos.id;
    }
    const u = await db.masterListEntry.findUnique({ where: { id } });
    if (!u || u.listType !== 'UOM') throw invalid('stockUomId', 'no such unit');
    if (!u.isActive) throw invalid('stockUomId', `"${u.name}" is disabled`);
    if (!u.erpName) throw conflict(`Unit "${u.name}" is not in accounting yet: wait for its sync`);
    return u.id;
  }

  private async requireHsn(db: Db, id: string, type: 'GOODS' | 'SERVICE') {
    const h = await db.hsnCode.findUnique({
      where: { id },
      include: { _count: { select: { rates: true } } },
    });
    if (!h) throw invalid('hsnCodeId', 'no such HSN/SAC code');
    if (!h.isActive) throw invalid('hsnCodeId', `${h.code} is disabled`);
    if (h.kind !== type)
      throw invalid(
        'hsnCodeId',
        type === 'SERVICE'
          ? 'services need a SAC code (starts with 99)'
          : 'goods need an HSN code (SAC codes start with 99)',
      );
    if (!h._count.rates) throw invalid('hsnCodeId', `${h.code} has no GST rate yet: add one first`);
  }

  private async requireAttributes(db: Db, ids: string[]) {
    if (new Set(ids).size !== ids.length) throw invalid('attributeIds', 'an option appears twice');
    for (const id of ids) {
      const a = await db.itemAttribute.findUnique({ where: { id } });
      if (!a) throw invalid('attributeIds', 'no such option');
      if (!a.isActive) throw invalid('attributeIds', `option ${a.name} is disabled`);
    }
  }

  private async checkUnits(db: Db, units: ItemUnitDto[], stockUomId: string) {
    const seen = new Set<string>();
    const out: { uomId: string; conversionFactor: number | null; isVariable: boolean }[] = [];
    for (const u of units) {
      if (u.uomId === stockUomId) throw invalid('units', 'the stock unit is not an extra unit');
      if (seen.has(u.uomId)) throw invalid('units', 'a unit appears twice');
      seen.add(u.uomId);
      const isVariable = !!u.isVariable;
      if (isVariable === (u.conversionFactor !== undefined && u.conversionFactor !== null))
        throw invalid('units', 'give either a fixed conversionFactor or isVariable: true');
      const e = await db.masterListEntry.findUnique({ where: { id: u.uomId } });
      if (!e || e.listType !== 'UOM') throw invalid('units', 'no such unit');
      if (!e.isActive) throw invalid('units', `"${e.name}" is disabled`);
      out.push({
        uomId: u.uomId,
        conversionFactor: isVariable ? null : u.conversionFactor!,
        isVariable,
      });
    }
    return out;
  }

  private async replaceUnits(
    tx: Tx,
    itemId: string,
    units: { uomId: string; conversionFactor: number | null; isVariable: boolean }[],
  ) {
    await tx.itemUnit.deleteMany({ where: { itemId } });
    if (units.length) await tx.itemUnit.createMany({ data: units.map((u) => ({ itemId, ...u })) });
  }
}

function checkServiceRules(type: 'GOODS' | 'SERVICE', isMain: boolean, trackLots: boolean) {
  if (type !== 'SERVICE') return;
  if (isMain) throw invalid('attributeIds', 'services have no variants');
  if (trackLots) throw invalid('trackLots', 'services have no stock, so no lots');
}

/** Which of the given fields really differ from the stored item. */
function changedFields(cur: ItemRow, dto: UpdateItemDto): string[] {
  const n = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));
  const out: string[] = [];
  const simple = [
    'itemName',
    'description',
    'itemType',
    'itemGroupId',
    'stockUomId',
    'hsnCodeId',
    'canBuy',
    'itcBlocked',
    'canSell',
    'trackLots',
  ] as const;
  for (const f of simple) {
    if (dto[f] === undefined) continue;
    const now = f === 'description' ? (cur.description ?? '') : cur[f];
    const next = f === 'description' ? (dto.description ?? '') : dto[f];
    if (now !== next) out.push(f);
  }
  if (
    dto.standardSellingRate !== undefined &&
    dto.standardSellingRate !== n(cur.standardSellingRate)
  )
    out.push('standardSellingRate');
  if (dto.standardBuyingRate !== undefined && dto.standardBuyingRate !== n(cur.standardBuyingRate))
    out.push('standardBuyingRate');
  if (dto.attributeIds !== undefined) {
    const now = cur.attributes.map((a) => a.attributeId).join(',');
    if (now !== dto.attributeIds.join(',')) out.push('attributeIds');
  }
  if (dto.units !== undefined) {
    const norm = (u: { uomId: string; conversionFactor: number | null; isVariable: boolean }) =>
      `${u.uomId}:${u.isVariable ? 'v' : u.conversionFactor}`;
    const now = cur.units
      .map((u) => norm({ ...u, conversionFactor: n(u.conversionFactor) }))
      .sort()
      .join('|');
    const next = dto.units
      .map((u) =>
        norm({
          uomId: u.uomId,
          conversionFactor: u.conversionFactor ?? null,
          isVariable: !!u.isVariable,
        }),
      )
      .sort()
      .join('|');
    if (now !== next) out.push('units');
  }
  return out;
}
