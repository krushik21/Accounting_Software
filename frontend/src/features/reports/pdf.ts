/** A report table as a PDF file. The CSV stays the complete copy; the PDF is the one to print. */

export interface PdfColumn {
  h: string;
  money?: boolean;
  num?: boolean;
}

/** What is printed above every table. */
export interface PdfHeading {
  company: string;
  gstin: string;
  report: string;
  /** "1 Apr 2026 to 31 Mar 2027", or "As on 24 Dec 2026". */
  period: string;
}

export interface PdfTable {
  columns: PdfColumn[];
  rows: (string | number | null | undefined)[][];
  /** Total and similar lines, by row number: printed bold. */
  bold: Set<number>;
}

/**
 * Reports too wide for a page, by report id: the columns that are printed. Every other report is
 * printed whole.
 */
export const PDF_COLUMNS: Record<string, string[]> = {
  'sales-register': ['app_code', 'posting_date', 'customer_name', 'tax_id', 'net_total', 'tax_total', 'grand_total', 'outstanding_amount'],
  'purchase-register': ['app_code', 'posting_date', 'supplier_name', 'tax_id', 'bill_no', 'net_total', 'total_tax', 'grand_total', 'outstanding_amount'],
  receivables: ['app_code', 'posting_date', 'party', 'due_date', 'invoiced', 'paid', 'credit_note', 'outstanding', 'age'],
  payables: ['app_code', 'posting_date', 'party', 'bill_no', 'due_date', 'invoiced', 'paid', 'credit_note', 'outstanding', 'age'],
  'receivables-ageing': ['party', 'invoiced', 'paid', 'outstanding', 'range0', 'range1', 'range2', 'range3', 'range4'],
  'payables-ageing': ['party', 'invoiced', 'paid', 'outstanding', 'range0', 'range1', 'range2', 'range3', 'range4'],
  'general-ledger': ['posting_date', 'account', 'voucher_no', 'app_code', 'party', 'debit', 'credit', 'balance'],
  'item-sales-register': ['app_code', 'posting_date', 'customer_name', 'item_name', 'stock_qty', 'rate', 'amount', 'total_tax', 'total'],
  'item-purchase-register': ['app_code', 'posting_date', 'supplier_name', 'item_name', 'stock_qty', 'rate', 'amount', 'total_tax', 'total'],
  'gst-sales-register': ['app_code', 'posting_date', 'customer_name', 'billing_address_gstin', 'gst_hsn_code', 'qty', 'taxable_value', 'cgst_amount', 'sgst_amount', 'igst_amount', 'total_amount'],
  'gst-purchase-register': ['app_code', 'posting_date', 'gst_hsn_code', 'qty', 'taxable_value', 'cgst_amount', 'sgst_amount', 'igst_amount', 'total_amount'],
};

const amount = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

/** The PDF's built-in font has no rupee sign, so amounts are printed without one. */
export function pdfCell(column: PdfColumn, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (column.money) return amount.format(Number(value));
  if (column.num) return count.format(Number(value));
  return String(value).replace(/₹/g, 'Rs.');
}

export async function buildPdf(heading: PdfHeading, table: PdfTable) {
  // loaded only when someone asks for a PDF
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: table.columns.length > 6 ? 'landscape' : 'portrait' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const right = (i: number) => !!(table.columns[i]?.money || table.columns[i]?.num);

  autoTable(doc, {
    head: [table.columns.map((c) => c.h)],
    body: table.rows.map((row) => table.columns.map((c, i) => pdfCell(c, row[i]))),
    margin: { top: 30, left: 10, right: 10, bottom: 14 },
    styles: { fontSize: table.columns.length > 9 ? 7 : 8, cellPadding: 1.6, overflow: 'linebreak' },
    headStyles: { fillColor: [241, 245, 249], textColor: 40 },
    didParseCell: ({ cell, column, row, section }) => {
      if (right(column.index)) cell.styles.halign = 'right';
      if (section === 'body' && table.bold.has(row.index)) cell.styles.fontStyle = 'bold';
    },
    didDrawPage: () => {
      doc.setFontSize(12);
      doc.text(heading.company, 10, 12);
      doc.setFontSize(9);
      if (heading.gstin) doc.text(`GSTIN ${heading.gstin}`, 10, 17);
      doc.text([heading.report, heading.period].filter(Boolean).join('  |  '), 10, 23);
      doc.text('Amounts in rupees', width - 10, 23, { align: 'right' });
    },
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.text(`Page ${page} of ${pages}`, width - 10, height - 6, { align: 'right' });
  }
  return doc;
}

export async function downloadPdf(filename: string, heading: PdfHeading, table: PdfTable) {
  (await buildPdf(heading, table)).save(filename);
}
