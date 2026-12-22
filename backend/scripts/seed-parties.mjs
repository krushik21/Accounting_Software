#!/usr/bin/env node
/**
 * Adds 5 demo customers and 5 demo suppliers to ONE company through the app's own API, so each one
 * is saved in the app and sent to that company's own ERPNext site (the same as typing them in).
 *
 *   SEED_EMAIL=you@example.com SEED_PASSWORD='...' SEED_COMPANY='Neel Fabrics Test' \
 *     node backend/scripts/seed-parties.mjs
 *
 * Optional: SEED_API (default http://localhost:3001/api), SEED_TAG (added to every name, default
 * the company's short code, so the same names can be used in another company), SEED_DRY=1 (only
 * print what would be created; needs no login). Names already used in the company are skipped.
 */
/* global console, process, fetch */
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** GSTIN check character (the same rule the app checks). */
export function gstinWithCheck(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return first14 + CHARS[(36 - (sum % 36)) % 36];
}

const CITY = {
  '24': ['Surat', '395003'],
  '27': ['Mumbai', '400001'],
  '29': ['Bengaluru', '560001'],
  '07': ['New Delhi', '110001'],
  '33': ['Chennai', '600001'],
};

/** The 10 parties: [name, registered?, state code, PAN-like letters]. */
const CUSTOMERS = [
  ['Meera Garments', true, '24', 'AAACM1111A'],
  ['Kavya Fashions', true, '27', 'AAACK2222B'],
  ['Urban Weave Retail', true, '29', 'AAACU3333C'],
  ['Rohit Tailors', false, '24', null],
  ['Anjali Boutique', false, '07', null],
];
const SUPPLIERS = [
  ['Ramesh Textile Mills', true, '24', 'AAACR4444D'],
  ['Shah Yarn Traders', true, '27', 'AAACS5555E'],
  ['Deccan Dyeing Works', true, '29', 'AAACD6666F'],
  ['Local Thread House', false, '24', null],
  ['Madras Cotton Agency', true, '33', 'AAACM7777G'],
];

export function buildParties(tag) {
  const mk = ([name, registered, state, pan], kind, i) => {
    const [city, pincode] = CITY[state];
    const addr = (type, line1) => ({
      addressType: type,
      line1,
      city,
      stateCode: state,
      pincode,
      isPrimary: true,
    });
    return {
      name: `${name} ${tag}`,
      [kind === 'customer' ? 'customerType' : 'supplierType']: 'COMPANY',
      gstCategory: registered ? 'REGISTERED_REGULAR' : 'UNREGISTERED',
      ...(registered ? { gstin: gstinWithCheck(`${state}${pan}1Z`) } : {}),
      addresses: [addr('BILLING', `${10 + i} Textile Market Road`), addr('SHIPPING', `Godown ${i + 1}, Market Yard`)],
    };
  };
  return {
    customers: CUSTOMERS.map((c, i) => mk(c, 'customer', i)),
    suppliers: SUPPLIERS.map((s, i) => mk(s, 'supplier', i)),
  };
}

async function main() {
  const base = process.env.SEED_API ?? 'http://localhost:3001/api';
  const dry = process.env.SEED_DRY === '1';
  if (dry) {
    const p = buildParties(process.env.SEED_TAG ?? 'XYZ');
    console.log(JSON.stringify(p, null, 2));
    return;
  }
  const { SEED_EMAIL: email, SEED_PASSWORD: password } = process.env;
  if (!email || !password) {
    console.error('Set SEED_EMAIL and SEED_PASSWORD (your own login) first. See the top of this file.');
    process.exit(1);
  }
  const call = async (method, path, body, headers) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message ?? `${method} ${path} -> ${res.status}`);
    return json.data;
  };
  const { accessToken } = await call('POST', '/auth/login', { email, password });
  const auth = { authorization: `Bearer ${accessToken}` };
  const companies = await call('GET', '/companies', undefined, auth);
  const want = process.env.SEED_COMPANY;
  const co = want ? companies.find((c) => c.name === want) : companies.length === 1 ? companies[0] : null;
  if (!co) {
    console.error(`Several companies: set SEED_COMPANY to one of: ${companies.map((c) => c.name).join(', ')}`);
    process.exit(1);
  }
  if (!co.accountingReady) {
    console.error(`"${co.name}" is not ready in accounting yet. Wait until its setup finishes, then run this again.`);
    process.exit(1);
  }
  const h = { ...auth, 'x-company-id': co.id };
  const get = (p) => call('GET', p, undefined, h);
  const post = (p, b) => call('POST', p, b, h);

  const tag = process.env.SEED_TAG ?? co.abbreviation;
  const { customers, suppliers } = buildParties(tag);

  // Parties need a group; a new company has none until one is added.
  const groups = await get('/masters/lists/SUPPLIER_GROUP');
  let supplierGroupId = (Array.isArray(groups) ? groups : groups.entries ?? [])[0]?.id;
  if (!supplierGroupId) {
    supplierGroupId = (await post('/masters/lists/SUPPLIER_GROUP', { name: 'Fabric Mills' })).id;
    console.log('  made   supplier group "Fabric Mills"');
  }

  const cGroups = await get('/masters/lists/CUSTOMER_GROUP');
  let customerGroupId = (Array.isArray(cGroups) ? cGroups : cGroups.entries ?? [])[0]?.id;
  if (!customerGroupId) {
    customerGroupId = (await post('/masters/lists/CUSTOMER_GROUP', { name: 'Retail Buyers' })).id;
    console.log('  made   customer group "Retail Buyers"');
  }

  const haveC = new Set((await get('/customers?pageSize=100')).customers.map((c) => c.name));
  const haveS = new Set((await get('/suppliers?pageSize=100')).suppliers.map((s) => s.name));

  const settle = async (path, id) => {
    for (let i = 0; i < 40; i++) {
      const d = await get(`${path}/${id}`);
      if (d.syncStatus === 'SUCCESS' || d.syncStatus === 'FAILED') return d;
      await sleep(1500);
    }
    return get(`${path}/${id}`);
  };
  const make = async (kind, body, have) => {
    if (have.has(body.name)) return console.log(`  skip   ${kind} ${body.name} (already there)`);
    try {
      const path = kind === 'customer' ? '/customers' : '/suppliers';
      const row = await post(path, kind === 'supplier' ? { ...body, supplierGroupId } : { ...body, customerGroupId });
      const done = await settle(path, row.id);
      console.log(
        done.syncStatus === 'SUCCESS'
          ? `  ok     ${kind} ${row.code} ${body.name}`
          : `  FAILED ${kind} ${body.name}: ${done.syncError ?? 'not synced'}`,
      );
    } catch (e) {
      console.log(`  FAILED ${kind} ${body.name}: ${e.message}`);
    }
  };
  console.log(`Company: ${co.name}`);
  for (const c of customers) await make('customer', c, haveC);
  for (const s of suppliers) await make('supplier', s, haveS);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
