import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { HttpStatus } from '@nestjs/common';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Column } from './columns.js';

export const MAX_ROWS = 500;

export interface SheetRow {
  /** Row number as the spreadsheet shows it. */
  row: number;
  values: Record<string, string>;
}

const badFile = (issue: string) =>
  new AppError(ErrorCode.VALIDATION_FAILED, issue, HttpStatus.BAD_REQUEST, false, [
    { field: 'file', issue },
  ]);

const norm = (h: string) => h.toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim();

/** Reads the first sheet of an .xlsx or a .csv file into rows keyed by column key. */
export async function readRows(
  file: { originalname: string; buffer: Buffer },
  columns: Column[],
): Promise<SheetRow[]> {
  const book = new ExcelJS.Workbook();
  let sheet: ExcelJS.Worksheet | undefined;
  try {
    if (/\.csv$/i.test(file.originalname)) {
      // keep every cell as typed: no numbers or dates, so leading zeros survive
      sheet = await book.csv.read(Readable.from(file.buffer.toString('utf8').replace(/^\uFEFF/, '')), {
        map: (v: string) => v,
      });
    } else {
      await book.xlsx.load(file.buffer as unknown as ArrayBuffer);
      sheet = book.worksheets[0];
    }
  } catch {
    throw badFile('The file could not be read. Upload the Excel sample (.xlsx) or a .csv file');
  }
  if (!sheet) throw badFile('The file has no sheet');

  const at = new Map<number, string>();
  sheet.getRow(1).eachCell((cell, n) => {
    const column = columns.find((c) => norm(c.header) === norm(cell.text));
    if (column) at.set(n, column.key);
  });
  const missing = columns.filter((c) => c.required && ![...at.values()].includes(c.key));
  if (missing.length)
    throw badFile(`Missing column: ${missing.map((c) => c.header).join(', ')}. Use the sample file`);

  const rows: SheetRow[] = [];
  sheet.eachRow((r, row) => {
    if (row === 1) return;
    const values: Record<string, string> = {};
    for (const [n, key] of at) {
      const cell = r.getCell(n);
      // a date cell would otherwise come out as a long English sentence
      values[key] =
        cell.value instanceof Date
          ? cell.value.toISOString().slice(0, 10)
          : String(cell.text ?? '').trim();
    }
    if (Object.values(values).some(Boolean)) rows.push({ row, values });
  });
  if (!rows.length) throw badFile('The file has no rows below the header');
  if (rows.length > MAX_ROWS)
    throw badFile(`At most ${MAX_ROWS} rows at a time: split the file into parts`);
  return rows;
}

/** The sample file: an empty sheet to fill, what each column means, and the names that are accepted. */
export async function sampleFile(
  columns: Column[],
  allowed: { title: string; values: string[] }[],
): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const data = book.addWorksheet('Data', { views: [{ state: 'frozen', ySplit: 1 }] });
  data.columns = columns.map((c) => ({
    header: c.required ? `${c.header} *` : c.header,
    width: Math.max(14, c.header.length + 6),
    // text, so Excel does not turn a PIN code or mobile number into something else
    style: { numFmt: '@' },
  }));
  data.getRow(1).font = { bold: true };

  const help = book.addWorksheet('Help');
  help.columns = [
    { header: 'Column', width: 22 },
    { header: 'Required', width: 10 },
    { header: 'What to type', width: 80 },
    { header: 'Example', width: 30 },
  ];
  help.getRow(1).font = { bold: true };
  for (const c of columns) help.addRow([c.header, c.required ? 'Yes' : '', c.help, c.example]);

  const lists = book.addWorksheet('Allowed values');
  allowed.forEach((list, i) => {
    const column = lists.getColumn(i + 1);
    column.width = 30;
    column.values = [list.title, ...list.values];
  });
  lists.getRow(1).font = { bold: true };
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** 10-02-2026, 10/02/2026 or 2026-02-10, as YYYY-MM-DD; null when it is not a real date. */
export function isoDate(value: string): string | null {
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value.trim());
  const iso = dmy
    ? `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`
    : value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}
