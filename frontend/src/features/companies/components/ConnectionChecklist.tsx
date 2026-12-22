import { CheckCircle2, XCircle } from 'lucide-react';
import type { ConnectionTestResult } from '../types/company.types';

/** The result of "Test connection": one line per check, in plain words. */
export function ConnectionChecklist({ result }: { result: ConnectionTestResult }) {
  return (
    <ul
      aria-label="Connection checks"
      className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"
    >
      {result.checks.map((c) => (
        <li key={c.id} className="flex items-start gap-2">
          {c.ok ? (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-label="Passed"
            />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="Failed" />
          )}
          <span className={c.ok ? 'text-slate-700' : 'text-red-700'}>
            <span className="font-medium">{c.label}:</span> {c.message}
          </span>
        </li>
      ))}
    </ul>
  );
}
