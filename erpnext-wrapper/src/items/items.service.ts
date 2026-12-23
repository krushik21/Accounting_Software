import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { ItemAttributeDto, ItemDto } from './dto/items.dto.js';

interface ErpAttribute {
  name: string;
  numeric_values?: 0 | 1;
  from_range?: number;
  to_range?: number;
  increment?: number;
  disabled?: 0 | 1;
  item_attribute_values?: { attribute_value: string; abbr: string }[];
}

interface ErpTaxRow {
  item_tax_template: string;
  valid_from?: string | null;
  minimum_net_rate?: number;
  maximum_net_rate?: number;
  tax_category?: string | null;
}

interface ErpItem {
  name: string;
  item_name?: string;
  description?: string;
  item_group?: string;
  stock_uom?: string;
  gst_hsn_code?: string;
  is_stock_item?: 0 | 1;
  include_item_in_manufacturing?: 0 | 1;
  is_purchase_item?: 0 | 1;
  is_sales_item?: 0 | 1;
  disabled?: 0 | 1;
  has_variants?: 0 | 1;
  variant_of?: string | null;
  attributes?: { attribute: string; attribute_value?: string | null }[];
  taxes?: ErpTaxRow[];
}

interface ErpTaxTemplate {
  name: string;
  gst_rate?: number;
  gst_treatment?: string;
}

interface ErpTaxTemplateDoc extends ErpTaxTemplate {
  taxes?: { tax_type: string; tax_rate?: number }[];
}

/** Legal GST rates for which India Compliance creates no template; we make them when first needed. */
const RATES_WE_ADD = [0.25, 3, 40];

/** Our GST treatment → India Compliance's gst_treatment on Item Tax Template (both spellings of exempt seen). */
const TREATMENT: Record<string, string[]> = {
  TAXABLE: ['Taxable'],
  NIL_RATED: ['Nil-Rated'],
  EXEMPT: ['Exempted', 'Exempt'],
  NON_GST: ['Non-GST'],
};

const bit = (b: boolean): 0 | 1 => (b ? 1 : 0);

/**
 * Items in ERPNext (REQ-ITM-003, 010). Each call receives the full state of one record and makes
 * ERPNext match it, checking before it creates, so a retry never creates anything twice.
 * ADR-017: items are always non-stock; no warehouse, units table, prices or batches are sent.
 */
@Injectable()
export class ItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  /** Variant option → Item Attribute. An option without values is created once it has values. */
  async upsertAttribute(
    tenantId: string,
    dto: ItemAttributeDto,
  ): Promise<{ erpName: string | null }> {
    await this.company(tenantId);
    if (!dto.isNumeric && dto.values.length === 0) return { erpName: null };
    const want = {
      numeric_values: bit(dto.isNumeric),
      from_range: dto.isNumeric ? (dto.fromRange ?? 0) : 0,
      to_range: dto.isNumeric ? (dto.toRange ?? 0) : 0,
      increment: dto.isNumeric ? (dto.increment ?? 0) : 0,
      disabled: bit(!dto.isActive),
      item_attribute_values: dto.isNumeric
        ? []
        : dto.values.map((v) => ({ attribute_value: v.value, abbr: v.abbreviation })),
    };
    const existing = await this.erp.getDoc<ErpAttribute>('Item Attribute', dto.name);
    if (!existing) {
      await this.erp.insertDoc('Item Attribute', { attribute_name: dto.name, ...want });
      return { erpName: dto.name };
    }
    const values = (rows?: { attribute_value: string; abbr: string }[]) =>
      (rows ?? []).map((r) => `${r.attribute_value}=${r.abbr}`).join('|');
    if (
      (existing.numeric_values ?? 0) !== want.numeric_values ||
      Number(existing.from_range ?? 0) !== want.from_range ||
      Number(existing.to_range ?? 0) !== want.to_range ||
      Number(existing.increment ?? 0) !== want.increment ||
      (existing.disabled ?? 0) !== want.disabled ||
      values(existing.item_attribute_values) !== values(want.item_attribute_values)
    )
      await this.erp.updateDoc('Item Attribute', dto.name, want);
    return { erpName: dto.name };
  }

  /** Item (plain, main item = template, or variant) as a non-stock item with HSN and GST rows. */
  async upsertItem(tenantId: string, dto: ItemDto): Promise<{ erpName: string }> {
    const company = await this.company(tenantId);
    await this.ensureHsn(dto.hsnCode, dto.hsnDescription);
    const taxes = await this.taxRows(company, dto.taxes);
    const want = {
      item_name: dto.itemName,
      description: dto.description || dto.itemName,
      item_group: dto.itemGroup,
      stock_uom: dto.stockUom,
      gst_hsn_code: dto.hsnCode,
      is_stock_item: 0 as const,
      include_item_in_manufacturing: 0 as const,
      is_purchase_item: bit(dto.canBuy),
      is_sales_item: bit(dto.canSell),
      disabled: bit(!dto.isActive),
    };
    const attributes = dto.attributes.map((a) =>
      dto.variantOf
        ? { attribute: a.attribute, attribute_value: a.value }
        : { attribute: a.attribute },
    );

    const existing = await this.erp.getDoc<ErpItem>('Item', dto.itemCode);
    if (!existing) {
      await this.erp.insertDoc('Item', {
        item_code: dto.itemCode,
        ...want,
        taxes,
        ...(dto.hasVariants
          ? { has_variants: 1, variant_based_on: 'Item Attribute', attributes }
          : {}),
        ...(dto.variantOf ? { variant_of: dto.variantOf, attributes } : {}),
      });
      return { erpName: dto.itemCode };
    }

    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(want))
      if ((existing as unknown as Record<string, unknown>)[k] !== v) patch[k] = v;
    if (taxKey(existing.taxes) !== taxKey(taxes)) patch.taxes = taxes;
    // A main item's options can still change while it has no variants (our app enforces that).
    if (
      dto.hasVariants &&
      (existing.attributes ?? []).map((a) => a.attribute).join('|') !==
        attributes.map((a) => a.attribute).join('|')
    )
      patch.attributes = attributes;
    if (Object.keys(patch).length) await this.erp.updateDoc('Item', dto.itemCode, patch);
    return { erpName: dto.itemCode };
  }

  /**
   * REQ-ITM-011: one page of the official HSN/SAC list (India Compliance's GST HSN Code), in code order.
   * `next` is the start of the following page, or null after the last one.
   */
  async hsnCatalog(
    tenantId: string,
    start: number,
    limit: number,
  ): Promise<{ codes: { code: string; description: string }[]; next: number | null }> {
    await this.company(tenantId);
    const rows = await this.erp.listDocs<{ name: string; hsn_code?: string; description?: string }>(
      'GST HSN Code',
      { fields: ['name', 'hsn_code', 'description'], start, limit, orderBy: 'name asc' },
    );
    const codes = rows
      .map((r) => ({
        code: String(r.hsn_code ?? r.name).trim(),
        description: (r.description ?? '').trim(),
      }))
      .filter((r) => /^[0-9]{2,8}$/.test(r.code));
    return { codes, next: rows.length === limit ? start + limit : null };
  }

  /** India Compliance ships the official HSN/SAC list; add the code if this site lacks it. */
  private async ensureHsn(code: string, description: string) {
    if (await this.erp.getDoc('GST HSN Code', code)) return;
    await this.erp.insertDoc('GST HSN Code', { hsn_code: code, description });
  }

  /** One ERPNext tax row per HSN rate row, using the company's India Compliance GST template. */
  private async taxRows(company: string, rows: ItemDto['taxes']): Promise<ErpTaxRow[]> {
    if (!rows.length) return [];
    const templates = await this.erp.listDocs<ErpTaxTemplate>('Item Tax Template', {
      filters: [
        ['company', '=', company],
        ['disabled', '=', 0],
      ],
      fields: ['name', 'gst_rate', 'gst_treatment'],
      limit: 500,
    });
    for (const r of rows) {
      if (r.gstTreatment !== 'TAXABLE' || !RATES_WE_ADD.includes(r.gstRate)) continue;
      const has = templates.some(
        (t) => t.gst_treatment === 'Taxable' && Number(t.gst_rate ?? 0) === r.gstRate,
      );
      if (!has) await this.addTemplate(company, templates, r.gstRate);
    }
    return rows.map((r) => {
      const match = templates
        .filter(
          (t) =>
            TREATMENT[r.gstTreatment].includes(t.gst_treatment ?? '') &&
            Number(t.gst_rate ?? 0) === r.gstRate,
        )
        .sort((a, b) => a.name.localeCompare(b.name))[0];
      if (!match)
        throw new WrapperError(
          ErrorCode.CONFLICT_STATE,
          `No GST template for ${r.gstRate}% (${r.gstTreatment}) in accounting for ${company}: create it in ERPNext first`,
          HttpStatus.CONFLICT,
        );
      return {
        item_tax_template: match.name,
        valid_from: r.validFrom,
        minimum_net_rate: r.minNetRate,
        // ERPNext rejects maximum_net_rate < minimum_net_rate, and treats 0 as "no range" only when min is 0.
        maximum_net_rate: r.maxNetRate ?? (r.minNetRate > 0 ? 999999999 : 0),
        tax_category: '',
      };
    });
  }

  /**
   * Copies the company's 18% template (same GST accounts, same signs) with every rate scaled to
   * `rate`. Without an 18% template nothing is made and the usual "no template" message follows.
   */
  private async addTemplate(company: string, templates: ErpTaxTemplate[], rate: number) {
    const base = templates.find(
      (t) => t.gst_treatment === 'Taxable' && Number(t.gst_rate ?? 0) === 18,
    );
    if (!base) return;
    const doc = await this.erp.getDoc<ErpTaxTemplateDoc>('Item Tax Template', base.name);
    if (!doc?.taxes?.length) return;
    const made = await this.erp.insertDoc<{ name: string }>('Item Tax Template', {
      title: `GST ${rate}%`,
      company,
      gst_treatment: 'Taxable',
      gst_rate: rate,
      taxes: doc.taxes.map((t) => ({
        tax_type: t.tax_type,
        tax_rate: (Number(t.tax_rate ?? 0) * rate) / 18,
      })),
    });
    templates.push({ name: made.name, gst_rate: rate, gst_treatment: 'Taxable' });
  }

  private async company(tenantId: string): Promise<string> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    return tenant.erpCompany;
  }
}

/** Order-independent comparison of tax rows (ERPNext may return them sorted differently). */
function taxKey(rows?: ErpTaxRow[]): string {
  return (rows ?? [])
    .map(
      (r) =>
        `${r.item_tax_template}|${r.valid_from ?? ''}|${Number(r.minimum_net_rate ?? 0)}|${Number(r.maximum_net_rate ?? 0)}|${r.tax_category ?? ''}`,
    )
    .sort()
    .join(';');
}
