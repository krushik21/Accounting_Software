import { StatusBadge } from '@/components/common/StatusBadge';
import { ApiClientError } from '@/services/api/api-error';

const message = (e: unknown) =>
  e instanceof ApiClientError
    ? (e.details?.map((d) => d.issue).join('; ') || e.message)
    : 'Something went wrong. Try again.';

export const Problem = ({ error }: { error: unknown }) =>
  error ? (
    <p role="alert" className="text-sm text-red-600">
      {message(error)}
    </p>
  ) : null;

export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block text-xs font-medium text-slate-600">
    <span className="mb-1 block">{label}</span>
    {children}
  </label>
);

/** A draft has nothing to sync; a cancel that failed is still in the books, and says so. */
export function JournalStatus({
  row,
}: {
  row: { status: string; syncStatus: string; syncError: string | null };
}) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <StatusBadge status={row.status} label={row.status === 'SUBMITTED' ? 'Posted' : undefined} />
      {row.status === 'DRAFT' ? null : (
        <StatusBadge
          status={row.syncStatus}
          label={
            row.status === 'CANCELLED' && row.syncStatus === 'FAILED' ? 'Cancel failed' : undefined
          }
        />
      )}
      {row.syncError ? <span className="text-xs text-red-600">{row.syncError}</span> : null}
    </span>
  );
}
