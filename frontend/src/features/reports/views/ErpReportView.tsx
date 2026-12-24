import { formatINR } from '@/lib/currency';
import { PDF_COLUMNS } from '../pdf';
import { ReportTable, type Col } from './ReportTable';
import type { ErpReport } from '../types';

interface ErpColumn {
  label: string;
  field: string;
  numeric: 'money' | 'num' | null;
  /** ERPNext tick boxes arrive as 1 / 0. */
  yesNo?: boolean;
}
interface Row {
  cells: Record<string, unknown>;
  indent: number;
}

/** ERPNext sends columns as objects or as "Label:Type:width" text; both become one shape. */
function normaliseColumns(columns: unknown[]): ErpColumn[] {
  return columns.flatMap((c, i): ErpColumn[] => {
    if (typeof c === 'string') {
      const [label = '', type = ''] = c.split(':');
      return [
        {
          label,
          field: String(i),
          numeric: type === 'Currency' ? 'money' : /^(Float|Int)/.test(type) ? 'num' : null,
        },
      ];
    }
    if (c && typeof c === 'object') {
      const o = c as {
        label?: string;
        fieldname?: string;
        fieldtype?: string;
        hidden?: number | boolean;
      };
      if (o.hidden) return [];
      const ft = o.fieldtype ?? '';
      return [
        {
          label: o.label ?? o.fieldname ?? '',
          field: o.fieldname ?? String(i),
          numeric: ft === 'Currency' ? 'money' : /^(Float|Int|Percent)/.test(ft) ? 'num' : null,
          yesNo: ft === 'Check',
        },
      ];
    }
    return [];
  });
}

/** The key each cell of a row has, in ERPNext's own column order (hidden columns included). */
function fieldAt(column: unknown, i: number): string {
  if (column && typeof column === 'object') {
    return (column as { fieldname?: string }).fieldname ?? String(i);
  }
  return String(i);
}

/** Rows come as objects, or as lists in column order (ERPNext adds its "Total" row that way). */
function normaliseRows(result: unknown[], columns: unknown[]): Row[] {
  return result.flatMap((r): Row[] => {
    if (Array.isArray(r)) {
      const cells = Object.fromEntries(r.map((v, i) => [fieldAt(columns[i], i), v]));
      return [{ cells, indent: 0 }];
    }
    if (r && typeof r === 'object') {
      const o = r as Record<string, unknown>;
      return [{ cells: o, indent: typeof o.indent === 'number' ? o.indent : 0 }];
    }
    return [];
  });
}

const hasContent = (row: Row) =>
  Object.entries(row.cells).some(
    ([k, v]) => k !== 'indent' && v !== null && v !== '' && v !== undefined,
  );

/** The ledger's own summary lines (Opening, Total, Closing): they describe the whole report. */
const SUMMARY = /^\W*(opening|total|closing)\b/i;
const labelOf = (row: Row): string => {
  const v = Object.values(row.cells).find((x) => typeof x === 'string' && x.trim() !== '');
  return typeof v === 'string' ? v.replace(/^'+|'+$/g, '') : '';
};
const isSummary = (row: Row) => {
  const first = Object.values(row.cells).find((x) => typeof x === 'string' && x.trim() !== '');
  return typeof first === 'string' && SUMMARY.test(first);
};

export function ErpReportView({ data, file }: { data: ErpReport; file: string }) {
  const columns = normaliseColumns(data.columns ?? []);
  const every = normaliseRows(data.result ?? [], data.columns ?? []).filter(hasContent);
  // Opening / Total / Closing are pulled out so they stay on screen on every page.
  const summary = every.filter(isSummary);
  const rows = summary.length ? every.filter((r) => !isSummary(r)) : every;
  const moneyCols = columns.filter((c) => c.numeric === 'money');
  const printed = PDF_COLUMNS[file];
  const cols: Col<Row>[] = columns.map((c, i) => ({
    h: c.label,
    csvOnly: !!printed && !printed.includes(c.field),
    money: c.numeric === 'money',
    num: c.numeric === 'num',
    v: (r) => {
      const v = r.cells[c.field];
      if (c.yesNo) return v ? 'Yes' : 'No';
      if (v === null || v === undefined || v === '') return c.numeric ? 0 : '';
      let text = typeof v === 'object' ? JSON.stringify(v) : (v as string | number);
      // ERPNext wraps its own headings in quotes: 'Profit for the year'
      if (typeof text === 'string') text = text.replace(/^'(.*)'$/, '$1');
      return i === 0 && r.indent ? `${'\u00A0\u00A0'.repeat(r.indent)}${text}` : text;
    },
  }));
  return (
    <div className="space-y-3">
      <ReportTable
        title="Report"
        rows={rows}
        cols={cols}
        file={file}
        emptyText="No entries in this period."
        loadAll={summary.length ? async () => every : undefined}
        summaryLabel={(r) => (isSummary(r) ? labelOf(r) : undefined)}
      />

      {summary.length ? (
        <div
          className="overflow-hidden rounded-xl border border-slate-200 bg-white"
          aria-label="Whole report summary"
        >
          <table className="w-full text-sm">
            <caption className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-left text-xs font-medium text-slate-500">
              Whole report, on every page
            </caption>
            <thead>
              <tr className="text-xs tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2 text-left font-medium" />
                {moneyCols.map((c) => (
                  <th key={c.field} className="px-4 py-2 text-right font-medium">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.map((r, i) => (
                <tr key={i} className="border-t border-slate-100 font-medium text-slate-900">
                  <td className="px-4 py-2">{labelOf(r)}</td>
                  {moneyCols.map((c) => (
                    <td key={c.field} className="px-4 py-2 text-right tabular-nums">
                      {formatINR(Number(r.cells[c.field] ?? 0))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
