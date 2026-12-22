import { formatINR } from '@/lib/currency';
import { ReportTable, type Col } from './ReportTable';
import type { ErpReport } from '../types';

interface ErpColumn {
  label: string;
  field: string;
  numeric: 'money' | 'num' | null;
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
          numeric: ft === 'Currency' ? 'money' : /^(Float|Int)/.test(ft) ? 'num' : null,
        },
      ];
    }
    return [];
  });
}

function normaliseRows(result: unknown[], columns: unknown[]): Row[] {
  return result.flatMap((r): Row[] => {
    if (Array.isArray(r)) {
      return [{ cells: Object.fromEntries(r.map((v, i) => [String(i), v])), indent: 0 }];
    }
    if (r && typeof r === 'object') {
      const o = r as Record<string, unknown>;
      return [{ cells: o, indent: typeof o.indent === 'number' ? o.indent : 0 }];
    }
    void columns;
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
  const cols: Col<Row>[] = columns.map((c, i) => ({
    h: c.label,
    money: c.numeric === 'money',
    num: c.numeric === 'num',
    v: (r) => {
      const v = r.cells[c.field];
      if (v === null || v === undefined || v === '') return c.numeric ? 0 : '';
      const text = typeof v === 'object' ? JSON.stringify(v) : (v as string | number);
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
