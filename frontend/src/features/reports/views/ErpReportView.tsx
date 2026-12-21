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

export function ErpReportView({ data, file }: { data: ErpReport; file: string }) {
  const columns = normaliseColumns(data.columns ?? []);
  const rows = normaliseRows(data.result ?? [], data.columns ?? []).filter(hasContent);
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
    <ReportTable
      title="Report"
      rows={rows}
      cols={cols}
      file={file}
      emptyText="No entries in this period."
    />
  );
}
