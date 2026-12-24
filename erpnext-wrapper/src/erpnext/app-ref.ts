import type { ErpNextClient } from './erpnext.client.js';

/**
 * A bill, note or payment carries the app's own id in its remarks. If ERPNext saved one but the
 * reply was lost, the app sends it again without knowing its name: this finds it, so that a
 * second copy is not made.
 */
export const appRefTag = (appRef: string) => `[app ${appRef}]`;

/** `text`, with the tag after it. */
export const withAppRef = (text: string | null | undefined, appRef: string | null | undefined) =>
  appRef ? [text, appRefTag(appRef)].filter(Boolean).join(' ') : (text ?? undefined);

/**
 * The name of the posted document already made for this id, or null. A draft left behind by an
 * attempt that stopped half way has no effect on the books and may be out of date (the user can
 * edit before retrying), so it is removed and made again.
 */
export async function findPosted(
  erp: Pick<ErpNextClient, 'listDocs' | 'deleteDoc'>,
  doctype: 'Sales Invoice' | 'Purchase Invoice' | 'Payment Entry' | 'Journal Entry',
  company: string,
  appRef: string | null | undefined,
): Promise<string | null> {
  if (!appRef) return null;
  const found = await erp.listDocs<{ name: string; docstatus: 0 | 1 | 2 }>(doctype, {
    filters: [
      ['company', '=', company],
      // a journal entry keeps our text under another name
      [doctype === 'Journal Entry' ? 'user_remark' : 'remarks', 'like', `%${appRefTag(appRef)}%`],
      ['docstatus', '!=', 2],
    ],
    fields: ['name', 'docstatus'],
  });
  for (const d of found) if ((d.docstatus ?? 0) === 0) await erp.deleteDoc(doctype, d.name);
  return found.find((d) => d.docstatus === 1)?.name ?? null;
}
