import { describe, it, expect, beforeEach } from 'vitest';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ItemsService } from './items.service.js';
import type { ItemDto } from './dto/items.dto.js';

const CO = 'Shree Krishna Textiles';
const prisma = {
  tenant: {
    findUnique: async ({ where }: { where: { tenantId: string } }) =>
      where.tenantId === 't1' ? { tenantId: 't1', erpCompany: CO, status: 'ACTIVE' } : null,
  },
};

const GARMENT_TAXES: ItemDto['taxes'] = [
  { validFrom: '2025-09-22', minNetRate: 0, maxNetRate: 2500, gstRate: 5, gstTreatment: 'TAXABLE' },
  {
    validFrom: '2025-09-22',
    minNetRate: 2500.01,
    maxNetRate: null,
    gstRate: 18,
    gstTreatment: 'TAXABLE',
  },
];

const MAIN: ItemDto = {
  itemCode: 'SHIRT-CTN',
  itemName: 'Cotton Shirt',
  description: null,
  itemType: 'GOODS',
  itemGroup: 'Garments',
  stockUom: 'Piece',
  hsnCode: '620520',
  hsnDescription: 'Shirts of cotton',
  canBuy: true,
  canSell: true,
  isActive: true,
  hasVariants: true,
  variantOf: null,
  attributes: [
    { attribute: 'Colour', value: null },
    { attribute: 'Size', value: null },
  ],
  taxes: GARMENT_TAXES,
};

const VARIANT: ItemDto = {
  ...MAIN,
  itemCode: 'SHIRT-CTN-RED-M',
  itemName: 'Cotton Shirt - Red - M',
  hasVariants: false,
  variantOf: 'SHIRT-CTN',
  attributes: [
    { attribute: 'Colour', value: 'Red' },
    { attribute: 'Size', value: 'M' },
  ],
};

describe('ItemsService (Wrapper)', () => {
  let erp: FakeErpNext;
  let svc: ItemsService;

  beforeEach(() => {
    erp = new FakeErpNext();
    erp.docs.set(
      'Item Tax Template',
      new Map(
        [
          { name: 'GST 5% - SKT', company: CO, gst_rate: 5, gst_treatment: 'Taxable' },
          { name: 'GST 12% - SKT', company: CO, gst_rate: 12, gst_treatment: 'Taxable' },
          { name: 'GST 18% - SKT', company: CO, gst_rate: 18, gst_treatment: 'Taxable' },
          { name: 'Nil-Rated - SKT', company: CO, gst_rate: 0, gst_treatment: 'Nil-Rated' },
          { name: 'Exempted - SKT', company: CO, gst_rate: 0, gst_treatment: 'Exempted' },
          { name: 'GST 5% - OTH', company: 'Other Co', gst_rate: 5, gst_treatment: 'Taxable' },
        ].map((t) => [t.name, t]),
      ),
    );
    svc = new ItemsService(prisma as unknown as PrismaService, erp as unknown as ErpNextClient);
  });

  describe('REQ-ITM-003 options → Item Attribute', () => {
    it('creates values with short forms; a retry writes nothing; added values update it', async () => {
      const dto = {
        name: 'Colour',
        isNumeric: false,
        values: [{ value: 'Red', abbreviation: 'RED' }],
        isActive: true,
      };
      expect(await svc.upsertAttribute('t1', dto)).toEqual({ erpName: 'Colour' });
      expect(await erp.getDoc('Item Attribute', 'Colour')).toMatchObject({
        attribute_name: 'Colour',
        numeric_values: 0,
        disabled: 0,
        item_attribute_values: [{ attribute_value: 'Red', abbr: 'RED' }],
      });
      erp.writes = [];
      await svc.upsertAttribute('t1', dto);
      expect(erp.writes).toEqual([]);
      await svc.upsertAttribute('t1', {
        ...dto,
        values: [...dto.values, { value: 'Blue', abbreviation: 'BLU' }],
      });
      expect(erp.writes).toEqual(['update:Item Attribute:Colour']);
    });

    it('numeric range; an option without values is not sent yet', async () => {
      await svc.upsertAttribute('t1', {
        name: 'Width',
        isNumeric: true,
        fromRange: 44,
        toRange: 60,
        increment: 2,
        values: [],
        isActive: true,
      });
      expect(await erp.getDoc('Item Attribute', 'Width')).toMatchObject({
        numeric_values: 1,
        from_range: 44,
        to_range: 60,
        increment: 2,
      });
      expect(
        await svc.upsertAttribute('t1', {
          name: 'Design',
          isNumeric: false,
          values: [],
          isActive: true,
        }),
      ).toEqual({
        erpName: null,
      });
      expect(await erp.getDoc('Item Attribute', 'Design')).toBeNull();
    });
  });

  describe('REQ-ITM-010 items', () => {
    it('main item = non-stock template with HSN and one GST row per rate row (price bands)', async () => {
      expect(await svc.upsertItem('t1', MAIN)).toEqual({ erpName: 'SHIRT-CTN' });
      expect(await erp.getDoc('GST HSN Code', '620520')).toMatchObject({
        description: 'Shirts of cotton',
      });
      expect(await erp.getDoc('Item', 'SHIRT-CTN')).toMatchObject({
        item_code: 'SHIRT-CTN',
        item_name: 'Cotton Shirt',
        description: 'Cotton Shirt',
        item_group: 'Garments',
        stock_uom: 'Piece',
        gst_hsn_code: '620520',
        is_stock_item: 0,
        include_item_in_manufacturing: 0,
        is_purchase_item: 1,
        is_sales_item: 1,
        disabled: 0,
        has_variants: 1,
        variant_based_on: 'Item Attribute',
        attributes: [{ attribute: 'Colour' }, { attribute: 'Size' }],
        taxes: [
          {
            item_tax_template: 'GST 5% - SKT',
            valid_from: '2025-09-22',
            minimum_net_rate: 0,
            maximum_net_rate: 2500,
            tax_category: '',
          },
          {
            item_tax_template: 'GST 18% - SKT',
            valid_from: '2025-09-22',
            minimum_net_rate: 2500.01,
            maximum_net_rate: 999999999,
            tax_category: '',
          },
        ],
      });
      const doc = (await erp.getDoc<Record<string, unknown>>('Item', 'SHIRT-CTN'))!;
      for (const f of ['item_defaults', 'uoms', 'standard_rate', 'has_batch_no'])
        expect(doc).not.toHaveProperty(f);
    });

    it('variant links to its main item with its values; a retry writes nothing', async () => {
      await svc.upsertItem('t1', MAIN);
      await svc.upsertItem('t1', VARIANT);
      expect(await erp.getDoc('Item', 'SHIRT-CTN-RED-M')).toMatchObject({
        variant_of: 'SHIRT-CTN',
        attributes: [
          { attribute: 'Colour', attribute_value: 'Red' },
          { attribute: 'Size', attribute_value: 'M' },
        ],
        is_stock_item: 0,
      });
      erp.writes = [];
      await svc.upsertItem('t1', VARIANT);
      expect(erp.writes).toEqual([]);
    });

    it('changes only what differs: a new rate row and a disable', async () => {
      await svc.upsertItem('t1', MAIN);
      erp.writes = [];
      await svc.upsertItem('t1', {
        ...MAIN,
        isActive: false,
        taxes: [
          ...GARMENT_TAXES,
          {
            validFrom: '2027-04-01',
            minNetRate: 0,
            maxNetRate: 2500,
            gstRate: 12,
            gstTreatment: 'TAXABLE',
          },
        ],
      });
      expect(erp.writes).toEqual(['update:Item:SHIRT-CTN']);
      const doc = (await erp.getDoc<{ disabled: number; taxes: unknown[] }>('Item', 'SHIRT-CTN'))!;
      expect(doc.disabled).toBe(1);
      expect(doc.taxes).toHaveLength(3);
    });

    it('service with SAC; nil-rated and exempt rows use their templates', async () => {
      await svc.upsertItem('t1', {
        ...MAIN,
        itemCode: 'FREIGHT',
        itemName: 'Freight',
        itemType: 'SERVICE',
        hsnCode: '996511',
        hasVariants: false,
        attributes: [],
        taxes: [
          {
            validFrom: '2025-09-22',
            minNetRate: 0,
            maxNetRate: null,
            gstRate: 0,
            gstTreatment: 'NIL_RATED',
          },
          {
            validFrom: '2026-04-01',
            minNetRate: 0,
            maxNetRate: null,
            gstRate: 0,
            gstTreatment: 'EXEMPT',
          },
        ],
      });
      const doc = (await erp.getDoc<{
        taxes: { item_tax_template: string }[];
        has_variants?: number;
      }>('Item', 'FREIGHT'))!;
      expect(doc.taxes.map((t) => t.item_tax_template)).toEqual([
        'Nil-Rated - SKT',
        'Exempted - SKT',
      ]);
      expect(doc.has_variants).toBeUndefined();
    });

    it('makes the 40%, 3% or 0.25% template from the 18% one when it is first needed', async () => {
    erp.docs.get('Item Tax Template')!.set('GST 18% - SKT', {
      name: 'GST 18% - SKT',
      company: CO,
      gst_rate: 18,
      gst_treatment: 'Taxable',
      taxes: [
        { tax_type: 'Output Tax CGST - SKT', tax_rate: 9 },
        { tax_type: 'Output Tax IGST - SKT', tax_rate: 18 },
        { tax_type: 'Output Tax IGST RCM - SKT', tax_rate: -18 },
      ],
    });
    const gold: ItemDto = {
      ...MAIN,
      taxes: [
        { validFrom: '2025-09-22', minNetRate: 0, maxNetRate: null, gstRate: 3, gstTreatment: 'TAXABLE' },
      ],
    };
    await svc.upsertItem('t1', gold);
    const made = [...erp.docs.get('Item Tax Template')!.values()].filter((t) => t.gst_rate === 3);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      company: CO,
      taxes: [{ tax_rate: 1.5 }, { tax_rate: 3 }, { tax_rate: -3 }],
    });
    await svc.upsertItem('t1', gold);
    expect([...erp.docs.get('Item Tax Template')!.values()].filter((t) => t.gst_rate === 3)).toHaveLength(1);
  });

  it('a rate with no GST template in the company is refused (not retried)', async () => {
      await expect(
        svc.upsertItem('t1', {
          ...MAIN,
          taxes: [
            {
              validFrom: '2025-09-22',
              minNetRate: 0,
              maxNetRate: null,
              gstRate: 40,
              gstTreatment: 'TAXABLE',
            },
          ],
        }),
      ).rejects.toMatchObject({ code: 'CONFLICT_STATE', retryable: false });
      expect(await erp.getDoc('Item', 'SHIRT-CTN')).toBeNull();
    });

    it('finishes after a failure part-way (ERPNext down at the Item step)', async () => {
      erp.failOn = 'insert:Item';
      await expect(svc.upsertItem('t1', MAIN)).rejects.toMatchObject({ retryable: true });
      erp.failOn = undefined;
      await svc.upsertItem('t1', MAIN);
      expect(erp.writes.filter((w) => w.startsWith('insert:GST HSN Code'))).toHaveLength(1);
      expect(await erp.getDoc('Item', 'SHIRT-CTN')).not.toBeNull();
    });

    it('REQ-ITM-011: reads the HSN/SAC list page by page in code order', async () => {
      erp.docs.set(
        'GST HSN Code',
        new Map(
          [
            { name: '620520', hsn_code: '620520', description: 'Of cotton ' },
            { name: '52', hsn_code: '52', description: 'Cotton' },
            { name: '996511', hsn_code: '996511', description: 'Road transport of goods' },
          ].map((d) => [d.name, d]),
        ),
      );
      const p1 = await svc.hsnCatalog('t1', 0, 2);
      expect(p1).toEqual({
        codes: [
          { code: '52', description: 'Cotton' },
          { code: '620520', description: 'Of cotton' },
        ],
        next: 2,
      });
      expect(await svc.hsnCatalog('t1', 2, 2)).toEqual({
        codes: [{ code: '996511', description: 'Road transport of goods' }],
        next: null,
      });
    });

    it('unknown tenant is refused', async () => {
      await expect(svc.upsertItem('nope', MAIN)).rejects.toMatchObject({
        code: 'TENANT_NOT_FOUND',
      });
    });
  });
});
