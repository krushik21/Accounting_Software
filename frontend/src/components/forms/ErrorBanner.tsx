import { AlertCircle } from 'lucide-react';
import { ApiClientError } from '@/services/api/api-error';

/**
 * The one way to show a failed save inside a form: the server's message plus every detail it sent
 * (e.g. "gstin: GSTIN check digit does not match"). Renders nothing for anything but an API error.
 */
export function ErrorBanner({ error }: { error: unknown }) {
  if (!(error instanceof ApiClientError)) return null;
  const extra = error.details.filter((d) => d.issue !== error.message);
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
    >
      <div className="flex items-start gap-2 font-medium">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error.message}</span>
      </div>
      {extra.length > 0 ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-6">
          {extra.map((d, i) => (
            <li key={i}>
              {d.field ? `${d.field}: ` : ''}
              {d.issue}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
