import { describe, expect, it } from 'vitest';
import { hsnFormSchema, itemFormSchema } from '@/features/items/schemas/items.schema';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';

describe('itemFormSchema', () => {
  it('accepts valid GOODS item and uppercases itemCode', () => {
    const res = itemFormSchema.safeParse({
      itemCode: 'shirt-ctn',
      itemName: 'Cotton Shirt',
      description: '',
      itemType: 'GOODS',
      itemGroupId: UUID_1,
      stockUomId: UUID_2,
      hsnCodeId: UUID_3,
      canBuy: true,
      canSell: true,
      standardSellingRate: '899',
      standardBuyingRate: '610',
      trackLots: false,
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.itemCode).toBe('SHIRT-CTN');
    }
  });

  it('allows blank itemCode for auto-generation', () => {
    const res = itemFormSchema.safeParse({
      itemCode: '',
      itemName: 'Cotton Yarn',
      description: '',
      itemType: 'GOODS',
      itemGroupId: UUID_1,
      stockUomId: UUID_2,
      hsnCodeId: UUID_3,
      canBuy: true,
      canSell: true,
      trackLots: false,
    });
    expect(res.success).toBe(true);
  });

  it('requires stockUomId for GOODS and rejects trackLots for SERVICE', () => {
    const goodsNoUom = itemFormSchema.safeParse({
      itemCode: 'YARN-01',
      itemName: 'Yarn',
      itemType: 'GOODS',
      itemGroupId: UUID_1,
      stockUomId: '',
      hsnCodeId: UUID_3,
      canBuy: true,
      canSell: true,
      trackLots: false,
    });
    expect(goodsNoUom.success).toBe(false);

    const serviceWithLots = itemFormSchema.safeParse({
      itemCode: 'DYE-JOB',
      itemName: 'Dyeing Job Work',
      itemType: 'SERVICE',
      itemGroupId: UUID_1,
      stockUomId: '',
      hsnCodeId: UUID_3,
      canBuy: true,
      canSell: true,
      trackLots: true,
    });
    expect(serviceWithLots.success).toBe(false);
  });
});

describe('hsnFormSchema', () => {
  it('validates 4–8 digit HSN code', () => {
    expect(
      hsnFormSchema.safeParse({
        code: '620520',
        description: 'Cotton shirts',
        kind: 'GOODS',
        gstRate: 5,
        gstTreatment: 'TAXABLE',
        validFrom: '2025-09-22',
      }).success,
    ).toBe(true);

    expect(
      hsnFormSchema.safeParse({
        code: '12',
        kind: 'GOODS',
        gstRate: 5,
        gstTreatment: 'TAXABLE',
        validFrom: '2025-09-22',
      }).success,
    ).toBe(false);
  });
});
