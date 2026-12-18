import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import type { HsnCode, HsnTaxRate } from '../generated/prisma/client.js';
import type { CreateHsnCodeDto, RateRowDto, UpdateHsnCodeDto } from './dto/items.dto.js';
import { findOverlap, gstRateProblem, ratesOn, todayIso, type RateRow } from './item-rules.js';
import { ItemsSync, conflict, invalid, notFound, type Tx } from './items-common.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export type HsnView = HsnCode & { rates: HsnTaxRate[]; ratesToday: RateRow[]; itemCount: number };

/**
 * HSN / SAC codes with dated GST rate rows (REQ-ITM-006). Items take their GST from here only
 * (owner, 2026-12-15). Rate rows are never edited: a newer row takes over from its date, and every
 * item with the code is sent to accounting again with the new rows.
 */
@Injectable()
export class HsnService {
  private readonly logger = new Logger('HsnCodes');
  constructor(private readonly sync: ItemsSync) {}

  async list(): Promise<HsnView[]> {
    const rows = await this.sync.prisma.hsnCode.findMany({
      include: rateInclude,
      orderBy: { code: 'asc' },
    });
    return Promise.all(rows.map((h) => this.decorate(this.sync.prisma, h)));
  }

  async get(id: string): Promise<HsnView> {
    return this.view(this.sync.prisma, id);
  }

  /** HSN codes are global (ADR-018): one row with its GST rates serves every company. */
  async create(actorId: string, dto: CreateHsnCodeDto): Promise<HsnView> {
    const rows: RateRow[] = [];
    for (const r of dto.rates ?? []) {
      const row = toRow(r);
      checkRow(row);
      const clash = findOverlap(rows, row);
      if (clash) throw invalid('rates', overlapMessage(row, clash));
      rows.push(row);
    }
    const description = await this.catalogDescription(dto.code, dto.description);
    const id = await this.sync.write(async (tx) => {
      const h = await tx.hsnCode.create({
        data: {
          code: dto.code,
          description,
          kind: dto.code.startsWith('99') ? 'SERVICE' : 'GOODS',
          createdById: actorId,
          rates: { create: rows.map((r) => ({ ...toDb(r), createdById: actorId })) },
        },
      });
      return h.id;
    }, 'This HSN/SAC code already exists');
    return this.get(id);
  }

  async update(
    actorId: string,
    id: string,
    dto: UpdateHsnCodeDto,
    ctx: RequestContext,
  ): Promise<HsnView> {
    await this.sync.write(async (tx) => {
      const h = await this.view(tx, id);
      if (dto.isActive === false) {
        const active = await tx.item.count({ where: { hsnCodeId: id, isActive: true } });
        if (active)
          throw conflict(`${active} active item(s) use this code: move or disable them first`);
      }
      await tx.hsnCode.update({
        where: { id },
        data: {
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      // The description is the GST HSN Code text in accounting; resend items when it changes.
      if (dto.description !== undefined && dto.description !== h.description)
        await this.resendItems(tx, id, actorId, ctx);
    });
    this.sync.worker.nudge();
    return this.get(id);
  }

  /** Adds a dated rate row and sends every item with this code to accounting again. */
  async addRate(
    actorId: string,
    id: string,
    dto: RateRowDto,
    ctx: RequestContext,
  ): Promise<HsnView> {
    const row = toRow(dto);
    checkRow(row);
    await this.sync.write(async (tx) => {
      const h = await this.view(tx, id);
      if (!h.isActive) throw conflict('This HSN/SAC code is disabled');
      const clash = findOverlap(h.rates.map(fromDb), row);
      if (clash) throw invalid('validFrom', overlapMessage(row, clash));
      await tx.hsnTaxRate.create({ data: { hsnCodeId: id, ...toDb(row), createdById: actorId } });
      const n = await this.resendItems(tx, id, actorId, ctx);
      this.logger.log(
        `HSN_RATE_ADDED hsn=${h.code} from=${row.validFrom} rate=${row.gstRate} items=${n} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`,
      );
    }, 'A rate row with this date and price band already exists');
    this.sync.worker.nudge();
    return this.get(id);
  }

  /**
   * REQ-ITM-011: once the shared list is imported, the code must be in it; its description is used
   * unless the admin gives one. Before the import, codes are typed with a description.
   */
  private async catalogDescription(code: string, given?: string): Promise<string> {
    const entry = await this.sync.prisma.hsnCatalogEntry.findUnique({ where: { code } });
    if (!entry && (await this.sync.prisma.hsnCatalogEntry.count()) > 0)
      throw invalid('code', `${code} is not in the official HSN/SAC list: check the code`);
    const description = given || entry?.description;
    if (!description)
      throw invalid(
        'description',
        'give a description (the shared HSN/SAC list is not imported yet)',
      );
    return description.slice(0, 300);
  }

  private async resendItems(
    tx: Tx,
    hsnCodeId: string,
    actorId: string,
    ctx: RequestContext,
  ): Promise<number> {
    const items = await tx.item.findMany({ where: { hsnCodeId }, select: { id: true } });
    for (const i of items) await this.sync.enqueueItem(tx, i.id, actorId, ctx);
    return items.length;
  }

  private async view(db: Tx | PrismaService, id: string): Promise<HsnView> {
    const h = await db.hsnCode.findUnique({ where: { id }, include: rateInclude });
    if (!h) throw notFound('HSN/SAC code');
    return this.decorate(db, h);
  }

  private async decorate(
    db: Tx | PrismaService,
    h: HsnCode & { rates: HsnTaxRate[] },
  ): Promise<HsnView> {
    return {
      ...h,
      ratesToday: ratesOn(h.rates.map(fromDb), todayIso()),
      itemCount: await db.item.count({ where: { hsnCodeId: h.id } }),
    };
  }
}

const rateInclude = {
  rates: { orderBy: [{ validFrom: 'asc' as const }, { minNetRate: 'asc' as const }] },
};

function toRow(r: RateRowDto): RateRow {
  return {
    validFrom: r.validFrom,
    minNetRate: r.minNetRate ?? 0,
    maxNetRate: r.maxNetRate ?? null,
    gstRate: r.gstRate,
    gstTreatment: r.gstTreatment,
  };
}

export function fromDb(r: HsnTaxRate): RateRow {
  return {
    validFrom: r.validFrom.toISOString().slice(0, 10),
    minNetRate: Number(r.minNetRate),
    maxNetRate: r.maxNetRate === null ? null : Number(r.maxNetRate),
    gstRate: Number(r.gstRate),
    gstTreatment: r.gstTreatment,
  };
}

function toDb(r: RateRow) {
  return {
    validFrom: new Date(`${r.validFrom}T00:00:00Z`),
    minNetRate: r.minNetRate,
    maxNetRate: r.maxNetRate,
    gstRate: r.gstRate,
    gstTreatment: r.gstTreatment as 'TAXABLE' | 'NIL_RATED' | 'EXEMPT' | 'NON_GST',
  };
}

function checkRow(r: RateRow) {
  const rateProblem = gstRateProblem(r.gstRate, r.validFrom);
  if (rateProblem) throw invalid('gstRate', rateProblem);
  if ((r.gstTreatment === 'TAXABLE') !== r.gstRate > 0)
    throw invalid(
      'gstTreatment',
      r.gstTreatment === 'TAXABLE'
        ? 'a taxable rate must be more than 0%'
        : 'nil-rated, exempt and non-GST rows have a 0% rate',
    );
  if (r.maxNetRate !== null && r.maxNetRate <= r.minNetRate)
    throw invalid('maxNetRate', 'maxNetRate must be more than minNetRate');
}

function overlapMessage(row: RateRow, clash: RateRow): string {
  const band = (r: RateRow) => `${r.minNetRate}–${r.maxNetRate ?? 'no limit'}`;
  return `price band ${band(row)} overlaps ${band(clash)} from ${clash.validFrom}`;
}
