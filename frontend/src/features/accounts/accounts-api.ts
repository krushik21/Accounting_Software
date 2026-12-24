import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';

export interface Account {
  name: string;
  label: string;
  parent: string;
  isGroup: boolean;
  rootType: string;
  accountType: string;
  disabled: boolean;
}

export interface AccountRow extends Account {
  depth: number;
  /** The group path above this row, e.g. "Liability / Loans". */
  path: string;
}

/** Rows in the order accounting sends them (parents first), with how deep each one sits. */
export function accountRows(accounts: Account[]): AccountRow[] {
  const made = new Map<string, AccountRow>();
  return accounts.map((a) => {
    const parent = made.get(a.parent);
    const row = {
      ...a,
      depth: parent ? parent.depth + 1 : 0,
      path: parent ? [parent.path, parent.label].filter(Boolean).join(' / ') : '',
    };
    made.set(a.name, row);
    return row;
  });
}

const BASE = '/proxy/accounts';

export const accountsApi = {
  list: () => unwrapApiResponse<{ accounts: Account[] }>(browserApiClient.get(BASE)),
  add: (body: { name: string; parent: string; isGroup: boolean }) =>
    unwrapApiResponse<Account>(browserApiClient.post(BASE, body)),
  makeGroup: (account: string) =>
    unwrapApiResponse<Account>(browserApiClient.post(`${BASE}/make-group`, { account })),
  setDisabled: (account: string, disabled: boolean) =>
    unwrapApiResponse<Account>(browserApiClient.post(`${BASE}/disable`, { account, disabled })),
};
