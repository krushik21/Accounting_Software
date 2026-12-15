import { describe, it, expect, beforeEach } from 'vitest';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PartyLinksService } from './party-links.service.js';
import type { PartyAddressDto, PartyContactDto } from './party-links.dto.js';

const BILL: PartyAddressDto = {
  ref: '11111111-1111-4111-8111-111111111111',
  erpName: null,
  addressType: 'BILLING',
  title: 'Ramesh Mills',
  line1: '12, Ring Road',
  line2: null,
  city: 'Surat',
  stateCode: '24',
  pincode: '395002',
  country: 'India',
  gstin: '24AAACR5055K1ZD',
  isPrimary: true,
  isActive: true,
};
const SHIP: PartyAddressDto = {
  ...BILL,
  ref: '22222222-2222-4222-8222-222222222222',
  addressType: 'SHIPPING',
  title: 'Godown',
  line1: 'Plot 5, GIDC',
  gstin: null,
  isPrimary: false,
};
const CONTACT: PartyContactDto = {
  ref: '33333333-3333-4333-8333-333333333333',
  erpName: null,
  firstName: 'Ramesh',
  lastName: 'Patel',
  email: 'accounts@rameshmills.in',
  mobile: '9876543210',
  phone: null,
  isPrimary: true,
  isActive: true,
};

describe('PartyLinksService (shared)', () => {
  let erp: FakeErpNext;
  let svc: PartyLinksService;
  beforeEach(() => {
    erp = new FakeErpNext();
    svc = new PartyLinksService(erp as unknown as ErpNextClient);
  });

  it('creates linked addresses and contacts with India Compliance fields and returns the primaries', async () => {
    const r = await svc.sync(
      'Supplier',
      'Ramesh Mills',
      'Registered Regular',
      [BILL, SHIP],
      [CONTACT],
    );
    expect(r.addresses).toHaveLength(2);
    expect(r.primaryAddress).toBe(r.addresses[0].erpName);
    expect(r.primaryContact).toBe(r.contacts[0].erpName);
    const bill = (await erp.getDoc<Record<string, unknown>>('Address', r.addresses[0].erpName))!;
    expect(bill).toMatchObject({
      address_type: 'Billing',
      state: 'Gujarat',
      gstin: '24AAACR5055K1ZD',
      gst_category: 'Registered Regular',
      is_primary_address: 1,
      links: [{ link_doctype: 'Supplier', link_name: 'Ramesh Mills' }],
    });
    const ship = (await erp.getDoc<Record<string, unknown>>('Address', r.addresses[1].erpName))!;
    expect(ship).toMatchObject({
      address_type: 'Shipping',
      gst_category: 'Unregistered',
      is_primary_address: 0,
    });
    const contact = (await erp.getDoc<Record<string, unknown>>('Contact', r.contacts[0].erpName))!;
    expect(contact.phone_nos).toEqual([{ phone: '9876543210', is_primary_mobile_no: 1 }]);
  });

  it('is idempotent with stored names and only writes what changed', async () => {
    const r = await svc.sync('Supplier', 'Ramesh Mills', 'Registered Regular', [BILL], [CONTACT]);
    const known = { ...BILL, erpName: r.addresses[0].erpName };
    const knownC = { ...CONTACT, erpName: r.contacts[0].erpName };
    erp.writes = [];
    await svc.sync('Supplier', 'Ramesh Mills', 'Registered Regular', [known], [knownC]);
    expect(erp.writes).toEqual([]);
    await svc.sync(
      'Supplier',
      'Ramesh Mills',
      'Registered Regular',
      [{ ...known, city: 'Navsari' }],
      [knownC],
    );
    expect(erp.writes).toEqual([`update:Address:${known.erpName}`]);
  });

  it('finds an address created by a lost earlier attempt instead of creating it twice', async () => {
    await svc.sync('Supplier', 'Ramesh Mills', 'Registered Regular', [BILL], []);
    erp.writes = [];
    await svc.sync('Supplier', 'Ramesh Mills', 'Registered Regular', [BILL], []);
    expect(erp.writes.filter((w) => w.startsWith('insert'))).toEqual([]);
  });

  it('disables an address instead of deleting it', async () => {
    const r = await svc.sync('Supplier', 'Ramesh Mills', 'Registered Regular', [BILL, SHIP], []);
    await svc.sync(
      'Supplier',
      'Ramesh Mills',
      'Registered Regular',
      [
        { ...BILL, erpName: r.addresses[0].erpName },
        { ...SHIP, erpName: r.addresses[1].erpName, isActive: false },
      ],
      [],
    );
    expect(
      (await erp.getDoc<Record<string, unknown>>('Address', r.addresses[1].erpName))!.disabled,
    ).toBe(1);
  });
});
