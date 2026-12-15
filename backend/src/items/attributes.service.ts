import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import type { ItemAttribute, ItemAttributeValue } from '../generated/prisma/client.js';
import type { CreateAttributeDto, UpdateAttributeDto } from './dto/items.dto.js';
import { ITEM_ATTRIBUTE_ENTITY } from './items-sync.handler.js';
import { ItemsSync, conflict, invalid, notFound, type Tx } from './items-common.js';

/** Colour, Size and Design are ready to use (owner, 2026-12-15); values are added by the admin. */
export const DEFAULT_ATTRIBUTES = ['Colour', 'Size', 'Design'] as const;

export type AttributeView = ItemAttribute & {
  values: ItemAttributeValue[];
  usedByVariants: boolean;
};

/** Variant options (REQ-ITM-003): values with short forms, or a number range. Name never changes. */
@Injectable()
export class AttributesService {
  private readonly logger = new Logger('ItemAttributes');
  constructor(private readonly sync: ItemsSync) {}

  async list(): Promise<AttributeView[]> {
    const rows = await this.sync.prisma.itemAttribute.findMany({
      include: { values: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
      orderBy: { name: 'asc' },
    });
    return Promise.all(
      rows.map(async (a) => ({ ...a, usedByVariants: await this.used(this.sync.prisma, a.id) })),
    );
  }

  async get(id: string): Promise<AttributeView> {
    return this.view(this.sync.prisma, id);
  }

  /** Creates Colour, Size and Design if missing. Safe to repeat. */
  async createDefaults(actorId: string, ctx: RequestContext): Promise<AttributeView[]> {
    const company = await this.sync.readyCompany();
    await this.sync.write(async (tx) => {
      for (const name of DEFAULT_ATTRIBUTES) {
        const exists = await tx.itemAttribute.findUnique({
          where: { companyId_name: { companyId: company.id, name } },
        });
        if (exists) continue;
        const a = await tx.itemAttribute.create({
          data: { companyId: company.id, name, createdById: actorId },
        });
        await this.sync.enqueueAttribute(tx, a.id, actorId, ctx);
      }
    });
    this.sync.worker.nudge();
    return this.list();
  }

  async create(
    actorId: string,
    dto: CreateAttributeDto,
    ctx: RequestContext,
  ): Promise<AttributeView> {
    const company = await this.sync.readyCompany();
    checkRange(dto.isNumeric ?? false, dto.fromRange, dto.toRange, dto.increment);
    if (dto.isNumeric && dto.values?.length)
      throw invalid('values', 'a numeric option has a range, not values');
    checkUniqueValues(dto.values ?? []);
    const id = await this.sync.write(async (tx) => {
      const a = await tx.itemAttribute.create({
        data: {
          companyId: company.id,
          name: dto.name,
          isNumeric: !!dto.isNumeric,
          fromRange: dto.isNumeric ? dto.fromRange : null,
          toRange: dto.isNumeric ? dto.toRange : null,
          increment: dto.isNumeric ? dto.increment : null,
          createdById: actorId,
          values: {
            create: (dto.values ?? []).map((v, i) => ({ ...v, sortOrder: i })),
          },
        },
      });
      await this.sync.enqueueAttribute(tx, a.id, actorId, ctx);
      return a.id;
    }, 'An option with this name already exists');
    this.sync.worker.nudge();
    return this.get(id);
  }

  async update(
    actorId: string,
    id: string,
    dto: UpdateAttributeDto,
    ctx: RequestContext,
  ): Promise<AttributeView> {
    await this.sync.write(async (tx) => {
      const a = await this.view(tx, id);
      const rangeChange = [dto.fromRange, dto.toRange, dto.increment].some((v) => v !== undefined);
      if (!a.isNumeric && rangeChange)
        throw invalid('fromRange', 'only numeric options have a range');
      if (a.isNumeric && dto.addValues?.length)
        throw invalid('addValues', 'a numeric option has a range, not values');
      if (rangeChange) {
        if (a.usedByVariants)
          throw conflict('Variants already use this option: its range cannot change');
        const from = dto.fromRange ?? Number(a.fromRange);
        const to = dto.toRange ?? Number(a.toRange);
        const step = dto.increment ?? Number(a.increment);
        checkRange(true, from, to, step);
        await tx.itemAttribute.update({
          where: { id },
          data: { fromRange: from, toRange: to, increment: step },
        });
      }
      for (const r of dto.renameValues ?? []) {
        const v = a.values.find((x) => x.value === r.value);
        if (!v) throw invalid('renameValues', `"${r.value}" is not a value of ${a.name}`);
        const usedBy = await tx.itemAttributeLink.count({
          where: { attributeId: id, value: r.value },
        });
        if (usedBy) throw conflict(`Variants already use "${r.value}": it cannot be renamed`);
        await tx.itemAttributeValue.update({ where: { id: v.id }, data: { value: r.newValue } });
      }
      if (dto.addValues?.length) {
        const all = [
          ...a.values.map((v) => ({ value: v.value, abbreviation: v.abbreviation })),
          ...dto.addValues,
        ];
        checkUniqueValues(all);
        const start = a.values.length;
        await tx.itemAttributeValue.createMany({
          data: dto.addValues.map((v, i) => ({ attributeId: id, ...v, sortOrder: start + i })),
        });
      }
      if (dto.isActive !== undefined)
        await tx.itemAttribute.update({ where: { id }, data: { isActive: dto.isActive } });
      this.logger.log(
        `ITEM_ATTRIBUTE_UPDATED id=${id} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`,
      );
      await this.sync.enqueueAttribute(tx, id, actorId, ctx);
    }, 'A value or short form already exists in this option');
    this.sync.worker.nudge();
    return this.get(id);
  }

  async retrySync(id: string): Promise<AttributeView> {
    await this.get(id);
    await this.sync.retry(ITEM_ATTRIBUTE_ENTITY, id);
    return this.get(id);
  }

  private async view(db: Tx, id: string): Promise<AttributeView> {
    const a = await db.itemAttribute.findUnique({
      where: { id },
      include: { values: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
    });
    if (!a) throw notFound('Option');
    return { ...a, usedByVariants: await this.used(db, id) };
  }

  private async used(db: Tx, id: string): Promise<boolean> {
    return (
      (await db.itemAttributeLink.count({ where: { attributeId: id, value: { not: null } } })) > 0
    );
  }
}

function checkRange(isNumeric: boolean, from?: number, to?: number, step?: number) {
  if (!isNumeric) {
    if (from !== undefined || to !== undefined || step !== undefined)
      throw invalid('isNumeric', 'set isNumeric to true to use a range');
    return;
  }
  if (from === undefined || to === undefined || step === undefined)
    throw invalid('fromRange', 'a numeric option needs fromRange, toRange and increment');
  if (to <= from) throw invalid('toRange', 'toRange must be more than fromRange');
  if ((to - from) / step > 1000)
    throw invalid('increment', 'the range gives more than 1000 values');
}

function checkUniqueValues(values: { value: string; abbreviation: string }[]) {
  const seen = new Set<string>();
  const abbr = new Set<string>();
  for (const v of values) {
    const key = v.value.toLowerCase();
    if (seen.has(key)) throw invalid('values', `"${v.value}" appears twice`);
    if (abbr.has(v.abbreviation))
      throw invalid('values', `short form "${v.abbreviation}" appears twice`);
    seen.add(key);
    abbr.add(v.abbreviation);
  }
}
