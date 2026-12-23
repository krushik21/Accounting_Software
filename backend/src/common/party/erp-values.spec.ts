import { describe, expect, it } from 'vitest';
import { SupplierType } from '../../generated/prisma/client.js';
import { GST_CATEGORY_ERP, PARTY_TYPE_ERP } from './party-rules.js';

// The values ERPNext 16 with India Compliance accepts in these dropdowns. Anything else is
// refused there and the record never reaches accounting.
const ERP_PARTY_TYPES = ['Company', 'Individual', 'Partnership'];
const ERP_GST_CATEGORIES = [
  'Registered Regular',
  'Registered Composition',
  'Unregistered',
  'SEZ',
  'Overseas',
  'Deemed Export',
  'UIN Holders',
  'Tax Deductor',
  'Tax Collector',
  'Input Service Distributor',
];

describe('values sent to ERPNext', () => {
  it('sends every party type as one ERPNext accepts', () => {
    for (const type of Object.values(SupplierType))
      expect(ERP_PARTY_TYPES, type).toContain(PARTY_TYPE_ERP[type]);
  });

  it('sends every GST category as one ERPNext accepts', () => {
    for (const value of Object.values(GST_CATEGORY_ERP))
      expect(ERP_GST_CATEGORIES).toContain(value);
  });
});
