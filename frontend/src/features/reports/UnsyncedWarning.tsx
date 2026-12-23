'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { APP_ROUTES } from '@/constants/routes';
import { reportsApi } from './api';

interface Unsynced {
  total: number;
  failed: number;
  waiting: number;
  documents: { type: string; side: 'sales' | 'purchase'; code: string; failed: boolean }[];
}

const count = (n: number) => `${n} ${n === 1 ? 'document has' : 'documents have'}`;

/** Said above every report while the books lack a document, so nobody files on short figures. */
export function UnsyncedWarning() {
  const { data } = useQuery({
    queryKey: ['reports-unsynced'],
    queryFn: () => reportsApi.get<Unsynced>('unsynced', {}),
    staleTime: 0,
    // waiting documents clear by themselves: look again until they do
    refetchInterval: (query) => (query.state.data?.waiting ? 10_000 : false),
  });
  if (!data?.total) return null;
  const more = data.total - data.documents.length;
  const sides = [...new Set(data.documents.filter((d) => d.failed).map((d) => d.side))];

  return (
    <div
      role="alert"
      className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-semibold">
          {count(data.total)} not reached the accounting books. Do not file on these figures yet.
        </p>
        <p>
          {data.documents
            .map((d) => `${d.type} ${d.code} (${d.failed ? 'failed' : 'waiting'})`)
            .join(', ')}
          {more > 0 ? ` and ${more} more` : ''}
        </p>
        {data.failed ? (
          <p>
            Failed ones need you: press Retry sync in{' '}
            {sides.map((s, i) => (
              <span key={s}>
                {i ? ' and ' : ''}
                <Link
                  href={s === 'sales' ? APP_ROUTES.SALES : APP_ROUTES.PURCHASES}
                  className="font-medium underline"
                >
                  {s === 'sales' ? 'Sales' : 'Purchases'}
                </Link>
              </span>
            ))}
            .
          </p>
        ) : (
          <p>They are being sent now; this message goes away by itself.</p>
        )}
      </div>
    </div>
  );
}
