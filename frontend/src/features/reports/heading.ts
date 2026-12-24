import { createContext } from 'react';
import type { PdfHeading } from './pdf';

/** The company, report and period on screen, for whatever a table is saved as. */
export const ReportHeading = createContext<PdfHeading>({
  company: '',
  gstin: '',
  report: '',
  period: '',
});
