'use client';

import { CheckCircle2, Database, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useDemoData } from '../hooks/useDemoData';

/**
 * For trying the app: adds orders, bills, invoices, payments, notes and returns in every state
 * (partly paid, partly delivered ...). Only shown when the server allows it (ALLOW_DEMO_DATA).
 */
export function LoadDemoDataButton() {
  const { status, start } = useDemoData();
  const [asking, setAsking] = useState(false);
  const s = status.data;
  if (!s?.enabled) return null;

  const done = s.log.filter((l) => l.startsWith('ok') || l.includes(' ok ')).length;
  const failed = s.log.filter((l) => l.includes('FAILED'));
  const last = [...s.log].reverse().find((l) => l.trim() !== '');

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-4 w-4 text-blue-600" />
            Try the app with sample data
          </CardTitle>
          <CardDescription>
            Adds about 100 documents to this company: orders part-received and part-delivered, bills
            and invoices unpaid, part-paid and paid, debit and credit notes, returns, and enough
            orders for a second page.
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={s.running || start.isPending}
          onClick={() => setAsking(true)}
        >
          {s.running ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading…
            </>
          ) : (
            'Load demo data'
          )}
        </Button>
      </CardHeader>
      {s.running || s.finishedAt ? (
        <CardContent className="space-y-1 text-sm">
          {s.running ? (
            <p className="text-slate-600">
              {done} steps done. {last ? last.replace(/^ok\s+/, '') : 'Starting…'}
            </p>
          ) : s.error ? (
            <p className="text-red-700">{s.error}</p>
          ) : (
            <p className="flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Done: {done} steps worked
              {failed.length ? `, ${failed.length} did not (see below)` : ''}.
            </p>
          )}
          {!s.running && failed.length ? (
            <ul className="list-disc space-y-0.5 pl-5 text-red-700">
              {failed.slice(0, 6).map((f) => (
                <li key={f}>{f.replace(/^FAILED\s+/, '')}</li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      ) : null}

      <ErrorBanner error={start.error} />
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Load demo data into this company?"
        description="This adds real entries (about 100 documents, stock and payments) to this company's books. Use it only on a test company. It takes a few minutes and uses your existing customer, supplier, item and warehouse."
        confirmLabel="Load demo data"
        isLoading={start.isPending}
        onConfirm={() => start.mutate(undefined, { onSettled: () => setAsking(false) })}
      />
    </Card>
  );
}
