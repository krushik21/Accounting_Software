/**
 * GST state codes → state names as India Compliance expects them on an Address.
 * ERPNext-specific naming lives only in the Wrapper (ADR-001).
 */
export const GST_STATES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep Islands',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

/**
 * India Compliance "place_of_supply" value: "24-Gujarat"; "96-Other Countries" for exports.
 * Returns null for a missing or unknown code (the field is then left to ERPNext's own default).
 */
export function placeOfSupplyLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  if (code === '96') return '96-Other Countries';
  const name = GST_STATES[code];
  return name ? `${code}-${name}` : null;
}

/** Indian financial year (1 April – 31 March) that contains the given date (YYYY-MM-DD). */
export function financialYearFor(date: string): { name: string; start: string; end: string } {
  const [y, m] = date.split('-').map(Number);
  const startYear = m >= 4 ? y : y - 1;
  return {
    name: `${startYear}-${startYear + 1}`,
    start: `${startYear}-04-01`,
    end: `${startYear + 1}-03-31`,
  };
}
