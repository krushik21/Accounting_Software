import { describe, expect, it } from 'vitest';
import { hsnFormSchema, itemFormSchema } from '@/features/items/schemas/items.schema';
import {
  createAttributeSchema,
  manageAttributeSchema,
} from '@/features/items/schemas/attributes.schema';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';

const goods = {
  itemCode: 'shirt-ctn',
  itemName: 'Cotton Shirt',
  description: '',
  itemType: 'GOODS' as const,
  itemGroupId: UUID_1,
  stockUomId: UUID_2,
  hsnCodeId: UUID_3,
  canBuy: true,
  itcBlocked: false,
  canSell: true,
  standardSellingRate: '899',
  standardBuyingRate: '610',
  trackLots: false,
  hasVariants: false,
  attributeIds: [] as string[],
  units: [] as { uomId: string; conversionFactor: string; isVariable: boolean }[],
};

describe('itemFormSchema', () => {
  it('accepts a valid GOODS item and uppercases itemCode', () => {
    const res = itemFormSchema.safeParse(goods);
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.itemCode).toBe('SHIRT-CTN');
  });

  it('allows blank itemCode for auto-generation', () => {
    expect(itemFormSchema.safeParse({ ...goods, itemCode: '' }).success).toBe(true);
  });

  it('requires stockUomId for GOODS and rejects lots / variants on a SERVICE', () => {
    expect(itemFormSchema.safeParse({ ...goods, stockUomId: '' }).success).toBe(false);
    const svc = { ...goods, itemType: 'SERVICE' as const, stockUomId: '' };
    expect(itemFormSchema.safeParse(svc).success).toBe(true);
    expect(itemFormSchema.safeParse({ ...svc, trackLots: true }).success).toBe(false);
    expect(
      itemFormSchema.safeParse({ ...svc, hasVariants: true, attributeIds: [UUID_4] }).success,
    ).toBe(false);
  });

  it('rates: max 2 decimals, no negatives', () => {
    expect(itemFormSchema.safeParse({ ...goods, standardSellingRate: '10.555' }).success).toBe(
      false,
    );
    expect(itemFormSchema.safeParse({ ...goods, standardBuyingRate: '-5' }).success).toBe(false);
    expect(itemFormSchema.safeParse({ ...goods, standardBuyingRate: '' }).success).toBe(true);
  });

  it('must be buyable or sellable', () => {
    expect(itemFormSchema.safeParse({ ...goods, canBuy: false, canSell: false }).success).toBe(
      false,
    );
  });

  it('a main item needs at least one variant option', () => {
    expect(itemFormSchema.safeParse({ ...goods, hasVariants: true }).success).toBe(false);
    expect(
      itemFormSchema.safeParse({ ...goods, hasVariants: true, attributeIds: [UUID_4] }).success,
    ).toBe(true);
  });

  it('extra units: not the stock unit, not duplicated, conversion unless variable', () => {
    const unit = { uomId: UUID_4, conversionFactor: '40', isVariable: false };
    expect(itemFormSchema.safeParse({ ...goods, units: [unit] }).success).toBe(true);
    expect(
      itemFormSchema.safeParse({ ...goods, units: [{ ...unit, uomId: UUID_2 }] }).success,
    ).toBe(false);
    expect(itemFormSchema.safeParse({ ...goods, units: [unit, unit] }).success).toBe(false);
    expect(
      itemFormSchema.safeParse({ ...goods, units: [{ ...unit, conversionFactor: '' }] }).success,
    ).toBe(false);
    expect(
      itemFormSchema.safeParse({
        ...goods,
        units: [{ ...unit, conversionFactor: '', isVariable: true }],
      }).success,
    ).toBe(true);
  });

  it('rejects unsafe characters in the item name', () => {
    expect(itemFormSchema.safeParse({ ...goods, itemName: 'Shirt <b>' }).success).toBe(false);
  });
});

const row = (over: Record<string, unknown> = {}) => ({
  validFrom: '2025-09-22',
  minNetRate: '',
  maxNetRate: '',
  gstRate: 5,
  gstTreatment: 'TAXABLE',
  ...over,
});

describe('hsnFormSchema', () => {
  it('validates 6 or 8 digit codes only', () => {
    expect(
      hsnFormSchema.safeParse({ code: '620520', description: 'Cotton shirts', rates: [row()] })
        .success,
    ).toBe(true);
    expect(hsnFormSchema.safeParse({ code: '62052010', rates: [row()] }).success).toBe(true);
    expect(hsnFormSchema.safeParse({ code: '12', rates: [row()] }).success).toBe(false);
    expect(hsnFormSchema.safeParse({ code: '6205', rates: [row()] }).success).toBe(false);
  });

  it('accepts the GST 2.0 apparel price-band preset (5% to 2500, 18% above)', () => {
    const res = hsnFormSchema.safeParse({
      code: '620520',
      rates: [
        row({ minNetRate: '0', maxNetRate: '2500' }),
        row({ minNetRate: '2500.01', gstRate: 18 }),
      ],
    });
    expect(res.success).toBe(true);
  });

  it('rejects overlapping bands on the same date', () => {
    const res = hsnFormSchema.safeParse({
      code: '620520',
      rates: [
        row({ minNetRate: '0', maxNetRate: '2500' }),
        row({ minNetRate: '2000', gstRate: 18 }),
      ],
    });
    expect(res.success).toBe(false);
  });

  it('enforces GST 2.0 rate dates and treatment/rate consistency', () => {
    expect(hsnFormSchema.safeParse({ code: '620520', rates: [row({ gstRate: 12 })] }).success).toBe(
      false,
    );
    expect(
      hsnFormSchema.safeParse({
        code: '620520',
        rates: [row({ gstRate: 12, validFrom: '2025-04-01' })],
      }).success,
    ).toBe(true);
    expect(
      hsnFormSchema.safeParse({
        code: '620520',
        rates: [row({ gstRate: 40, validFrom: '2025-04-01' })],
      }).success,
    ).toBe(false);
    expect(
      hsnFormSchema.safeParse({ code: '620520', rates: [row({ gstTreatment: 'EXEMPT' })] }).success,
    ).toBe(false);
    expect(
      hsnFormSchema.safeParse({
        code: '620520',
        rates: [row({ gstTreatment: 'EXEMPT', gstRate: 0 })],
      }).success,
    ).toBe(true);
    expect(hsnFormSchema.safeParse({ code: '620520', rates: [row({ gstRate: 0 })] }).success).toBe(
      false,
    );
  });

  it('up-to rate must exceed from-rate; description rules mirror the API', () => {
    expect(
      hsnFormSchema.safeParse({
        code: '620520',
        rates: [row({ minNetRate: '100', maxNetRate: '100' })],
      }).success,
    ).toBe(false);
    expect(
      hsnFormSchema.safeParse({ code: '620520', description: 'x', rates: [row()] }).success,
    ).toBe(false);
  });
});

describe('attribute schemas', () => {
  it('list attribute: unique values and short forms', () => {
    const base = { name: 'Colour', isNumeric: false, fromRange: '', toRange: '', increment: '' };
    expect(
      createAttributeSchema.safeParse({ ...base, values: [{ value: 'Red', abbreviation: 'red' }] })
        .success,
    ).toBe(true);
    expect(
      createAttributeSchema.safeParse({
        ...base,
        values: [
          { value: 'Red', abbreviation: 'R' },
          { value: 'red', abbreviation: 'RD' },
        ],
      }).success,
    ).toBe(false);
    expect(
      createAttributeSchema.safeParse({
        ...base,
        values: [
          { value: 'Red', abbreviation: 'R' },
          { value: 'Rose', abbreviation: 'R' },
        ],
      }).success,
    ).toBe(false);
  });

  it('numeric attribute: needs a sensible range', () => {
    const base = { name: 'Width', isNumeric: true, values: [] };
    expect(
      createAttributeSchema.safeParse({ ...base, fromRange: '44', toRange: '60', increment: '2' })
        .success,
    ).toBe(true);
    expect(
      createAttributeSchema.safeParse({ ...base, fromRange: '60', toRange: '44', increment: '2' })
        .success,
    ).toBe(false);
    expect(
      createAttributeSchema.safeParse({ ...base, fromRange: '0', toRange: '5000', increment: '1' })
        .success,
    ).toBe(false);
  });

  it('manage: new values cannot repeat existing ones', () => {
    const res = manageAttributeSchema.safeParse({
      isNumeric: false,
      fromRange: '',
      toRange: '',
      increment: '',
      renames: [],
      existing: [{ value: 'Red', abbreviation: 'R' }],
      values: [{ value: 'red', abbreviation: 'RD' }],
    });
    expect(res.success).toBe(false);
  });
});
