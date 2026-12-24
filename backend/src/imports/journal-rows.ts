import type { Account } from '../accounts/accounts.service.js';
import type { JournalLineDto, Kind } from '../journals/dto/journals.dto.js';
import { isoDate, type SheetRow } from './sheet.js';

export interface JournalEntryInput {
  postingDate: string;
  kind: Kind;
  narration: string;
  lines: JournalLineDto[];
}

export interface JournalGroup {
  rows: SheetRow[];
  entry: JournalEntryInput;
  /** What is wrong with single rows, by row number. */
  rowErrors: Map<number, string[]>;
  /** What is wrong with the entry as a whole. */
  errors: string[];
}

const KIND_WORDS: Record<string, Kind> = {
  journal: 'JOURNAL',
  contra: 'CONTRA',
  depreciation: 'DEPRECIATION',
  opening: 'OPENING',
};

const low = (s: string) => s.trim().toLowerCase();

/** Turns rows into entries: rows with the same Entry value belong together. */
export function journalGroups(sheet: SheetRow[], accounts: Account[]): JournalGroup[] {
  const byName = new Map(accounts.map((a) => [low(a.name), [a.name]]));
  const byLabel = new Map<string, string[]>();
  for (const a of accounts) byLabel.set(low(a.label), [...(byLabel.get(low(a.label)) ?? []), a.name]);

  const groups = new Map<string, SheetRow[]>();
  for (const line of sheet) {
    // a row without an Entry value is reported on its own
    const key = low(line.values.name ?? '') || `row ${line.row}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }

  return [...groups.values()].map((rows) => {
    const rowErrors = new Map<number, string[]>();
    const errors: string[] = [];
    let date = '';
    let kind: Kind | undefined;

    const lines = rows.map(({ row, values: v }) => {
      const wrong = (issue: string) => rowErrors.set(row, [...(rowErrors.get(row) ?? []), issue]);
      if (!v.name) wrong('Entry is empty');

      if (v.date) {
        const iso = isoDate(v.date);
        if (!iso) wrong(`Date "${v.date}" is not a date (use DD-MM-YYYY)`);
        else if (date && iso !== date) wrong('Rows of one entry must have the same date');
        else date = iso;
      }
      if (v.kind) {
        const word = KIND_WORDS[low(v.kind)];
        if (!word) wrong(`Kind "${v.kind}" is not Journal, Contra, Depreciation or Opening`);
        else if (kind && word !== kind) wrong('Rows of one entry must have the same kind');
        else kind = word;
      }

      const amount = (value: string | undefined, what: string) => {
        if (!value) return 0;
        const n = Number(value.replace(/[,₹\s]/g, ''));
        if (!Number.isFinite(n) || n < 0) wrong(`${what} "${value}" is not an amount`);
        return n;
      };
      const debit = amount(v.debit, 'Debit');
      const credit = amount(v.credit, 'Credit');
      if (debit > 0 === credit > 0) wrong('Give a debit or a credit, not both');

      let account = '';
      if (!v.account) wrong('Account is empty');
      else {
        const found = byName.get(low(v.account)) ?? byLabel.get(low(v.account)) ?? [];
        if (!found.length) wrong(`Account "${v.account}" is not in your accounts`);
        else if (found.length > 1)
          wrong(`More than one account is called "${v.account}": type one of ${found.join(', ')}`);
        else account = found[0]!;
      }
      return { account, debit, credit, ...(v.note ? { note: v.note } : {}) };
    });

    if (!date) errors.push('Date is empty');
    const narration =
      rows.find((r) => r.values.note)?.values.note ?? `Imported entry ${rows[0]!.values.name}`;
    return {
      rows,
      entry: { postingDate: date, kind: kind ?? 'JOURNAL', narration, lines },
      rowErrors,
      errors,
    };
  });
}

/** Two entries with the same signature are the same entry typed twice. */
export function signature(entry: JournalEntryInput, accounts: Account[]) {
  const temporary = new Set(accounts.filter((a) => a.accountType === 'Temporary').map((a) => a.name));
  const lines = entry.lines
    .filter((l) => entry.kind !== 'OPENING' || !temporary.has(l.account))
    .map((l) => `${l.account}:${Math.round((l.debit ?? 0) * 100)}:${Math.round((l.credit ?? 0) * 100)}`)
    .sort();
  return JSON.stringify([entry.postingDate, entry.kind, low(entry.narration), lines]);
}
