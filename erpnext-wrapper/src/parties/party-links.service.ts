import { Injectable } from '@nestjs/common';
import { GST_STATES } from '../companies/india-states.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PartyAddressDto, PartyContactDto } from './party-links.dto.js';

export type PartyDoctype = 'Customer' | 'Supplier';

export interface LinkedRef {
  ref: string;
  erpName: string;
}

export interface PartyLinksResult {
  addresses: LinkedRef[];
  contacts: LinkedRef[];
  /** ERPNext name of the active main BILLING address (null if none). */
  primaryAddress: string | null;
  /** ERPNext name of the active main contact (null if none). */
  primaryContact: string | null;
}

interface ErpAddress {
  name: string;
  [field: string]: unknown;
}

/**
 * SHARED (customers and suppliers, agreed 2026-12-15). Makes the party's ERPNext Addresses and
 * Contacts match the given state, linked by `links[{link_doctype, link_name}]` as in the owner's
 * Postman Customer/Supplier folders. Known records are found by their stored ERPNext name; new ones
 * are looked up first (title/type/line1/pincode, or name/email) so a retry never creates a duplicate.
 * Disabled addresses/contacts are disabled in ERPNext, never deleted.
 */
@Injectable()
export class PartyLinksService {
  constructor(private readonly erp: ErpNextClient) {}

  async sync(
    linkDoctype: PartyDoctype,
    linkName: string,
    gstCategory: string,
    addresses: PartyAddressDto[],
    contacts: PartyContactDto[],
  ): Promise<PartyLinksResult> {
    const link = { link_doctype: linkDoctype, link_name: linkName };
    const outA: LinkedRef[] = [];
    let primaryAddress: string | null = null;
    for (const a of addresses) {
      const state = GST_STATES[a.stateCode];
      if (!state) throw new Error(`Unknown GST state code ${a.stateCode}`);
      const want: Record<string, unknown> = {
        address_title: a.title,
        address_type: a.addressType === 'BILLING' ? 'Billing' : 'Shipping',
        address_line1: a.line1,
        address_line2: a.line2 ?? '',
        city: a.city,
        state,
        pincode: a.pincode,
        country: a.country,
        gstin: a.gstin ?? '',
        gst_category: a.gstin
          ? gstCategory
          : gstCategory === 'Overseas'
            ? 'Overseas'
            : 'Unregistered',
        is_primary_address: a.isPrimary && a.addressType === 'BILLING' ? 1 : 0,
        is_shipping_address: a.isPrimary && a.addressType === 'SHIPPING' ? 1 : 0,
        disabled: a.isActive ? 0 : 1,
      };
      const name = await this.upsert('Address', a.erpName, link, want, [
        ['address_title', '=', a.title],
        ['address_type', '=', want.address_type],
        ['address_line1', '=', a.line1],
        ['pincode', '=', a.pincode],
      ]);
      outA.push({ ref: a.ref, erpName: name });
      if (a.isActive && a.isPrimary && a.addressType === 'BILLING') primaryAddress = name;
    }

    const outC: LinkedRef[] = [];
    let primaryContact: string | null = null;
    for (const c of contacts) {
      const want: Record<string, unknown> = {
        first_name: c.firstName,
        last_name: c.lastName ?? '',
        email_ids: c.email ? [{ email_id: c.email, is_primary: 1 }] : [],
        phone_nos: [
          ...(c.mobile ? [{ phone: c.mobile, is_primary_mobile_no: 1 }] : []),
          ...(c.phone ? [{ phone: c.phone, is_primary_phone: 1 }] : []),
        ],
        // Contact has no "disabled" field: a disabled contact simply stops being the main one.
        is_primary_contact: c.isPrimary && c.isActive ? 1 : 0,
      };
      const name = await this.upsert('Contact', c.erpName, link, want, [
        ['first_name', '=', c.firstName],
        ...(c.email
          ? [['email_id', '=', c.email]]
          : c.mobile
            ? [['mobile_no', '=', c.mobile]]
            : []),
      ]);
      outC.push({ ref: c.ref, erpName: name });
      if (c.isActive && c.isPrimary) primaryContact = name;
    }
    return { addresses: outA, contacts: outC, primaryAddress, primaryContact };
  }

  private async upsert(
    doctype: 'Address' | 'Contact',
    erpName: string | null | undefined,
    link: { link_doctype: string; link_name: string },
    want: Record<string, unknown>,
    lookup: unknown[][],
  ): Promise<string> {
    let current = erpName ? await this.erp.getDoc<ErpAddress>(doctype, erpName) : null;
    if (!current) {
      const found = await this.erp.listDocs<{ name: string }>(doctype, {
        filters: [
          ['Dynamic Link', 'link_doctype', '=', link.link_doctype],
          ['Dynamic Link', 'link_name', '=', link.link_name],
          ...lookup,
        ],
        limit: 1,
      });
      if (found[0]) current = await this.erp.getDoc<ErpAddress>(doctype, found[0].name);
    }
    if (!current) {
      const created = await this.erp.insertDoc<{ name: string }>(doctype, {
        ...want,
        links: [link],
      });
      return created.name;
    }
    if (differs(current, want)) await this.erp.updateDoc(doctype, current.name, want);
    return current.name;
  }
}

/** True when any wanted field differs (child tables compared by their meaningful values). */
function differs(current: Record<string, unknown>, want: Record<string, unknown>): boolean {
  return Object.entries(want).some(([k, v]) => {
    const cur = current[k];
    if (Array.isArray(v)) {
      const strip = (rows: unknown) =>
        JSON.stringify(
          ((rows as Record<string, unknown>[] | undefined) ?? []).map((r) =>
            Object.fromEntries(
              Object.entries(r).filter(
                ([f]) =>
                  !['name', 'idx', 'parent', 'parenttype', 'parentfield', 'doctype'].includes(f),
              ),
            ),
          ),
        );
      return strip(cur) !== strip(v);
    }
    return (cur ?? (typeof v === 'number' ? 0 : '')) !== v;
  });
}
