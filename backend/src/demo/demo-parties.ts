import { gstinCheckChar } from '../companies/gstin.js';

/** Made-up parties for trying the app out. Used only by the testing button (DEMO_DATA=true). */
const CITY: Record<string, [string, string]> = {
  '24': ['Surat', '395003'],
  '27': ['Mumbai', '400001'],
  '29': ['Bengaluru', '560001'],
  '07': ['New Delhi', '110001'],
  '33': ['Chennai', '600001'],
};

/** [name, state code, PAN or null when not registered for GST] */
type Seed = [string, string, string | null];

const CUSTOMERS: Seed[] = [
  ['Meera Garments', '24', 'AAACM1111A'],
  ['Kavya Fashions', '27', 'AAACK2222B'],
  ['Urban Weave Retail', '29', 'AAACU3333C'],
  ['Rohit Tailors', '24', null],
  ['Anjali Boutique', '07', null],
];
const SUPPLIERS: Seed[] = [
  ['Ramesh Textile Mills', '24', 'AAACR4444D'],
  ['Shah Yarn Traders', '27', 'AAACS5555E'],
  ['Deccan Dyeing Works', '29', 'AAACD6666F'],
  ['Local Thread House', '24', null],
  ['Madras Cotton Agency', '33', 'AAACM7777G'],
];

function party([name, state, pan]: Seed, tag: string, i: number) {
  const [city, pincode] = CITY[state]!;
  const address = (addressType: 'BILLING' | 'SHIPPING', line1: string) => ({
    addressType,
    line1,
    city,
    stateCode: state,
    pincode,
    isPrimary: true,
  });
  const first14 = `${state}${pan}1Z`;
  return {
    name: `${name} ${tag}`,
    gstCategory: pan ? ('REGISTERED_REGULAR' as const) : ('UNREGISTERED' as const),
    ...(pan ? { gstin: first14 + gstinCheckChar(first14) } : {}),
    addresses: [
      address('BILLING', `${10 + i} Textile Market Road`),
      address('SHIPPING', `Godown ${i + 1}, Market Yard`),
    ],
  };
}

export function demoParties(tag: string) {
  return {
    customers: CUSTOMERS.map((s, i) => ({ ...party(s, tag, i), customerType: 'COMPANY' as const })),
    suppliers: SUPPLIERS.map((s, i) => ({ ...party(s, tag, i), supplierType: 'COMPANY' as const })),
  };
}
