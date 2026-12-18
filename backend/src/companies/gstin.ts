/** Valid GST state codes (first two digits of a GSTIN). Names are mapped by the Wrapper. */
export const GST_STATE_CODES = new Set([
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '26',
  '27',
  '29',
  '30',
  '31',
  '32',
  '33',
  '34',
  '35',
  '36',
  '37',
  '38',
  '97',
]);

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** 4th character of a PAN = holder type (P person, C company, H HUF, F firm, A AOP, B BOI, G govt, J juridical, L local authority, T trust). */
const PAN_HOLDER_TYPES = 'PCHFATBGJL';
const FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** GSTIN check character (last character), per the GSTN checksum rule. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** REQ-COM-003: returns a list of problems (empty = valid). */
export function validateGstin(gstin: string, stateCode: string): string[] {
  const problems: string[] = [];
  if (!FORMAT.test(gstin))
    return ['GSTIN format is not valid (15 characters, e.g. 24AAPFU0939F1Z1)'];
  if (!PAN_HOLDER_TYPES.includes(gstin[5]))
    problems.push('the PAN inside the GSTIN (characters 3–12) has an invalid holder type');
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14])
    problems.push('GSTIN check digit does not match (typing mistake?)');
  if (!GST_STATE_CODES.has(stateCode)) problems.push('state code is not a valid GST state code');
  if (gstin.slice(0, 2) !== stateCode)
    problems.push('first 2 digits of the GSTIN must match the state code');
  return problems;
}

/** PAN is characters 3–12 of the GSTIN. */
export function panFromGstin(gstin: string): string {
  return gstin.slice(2, 12);
}
