'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { downloadCsv, toCsv } from '@/features/reports/csv';
import { ApiClientError } from '@/services/api/api-error';
import { importsApi, type ImportKind, type ImportResult } from './imports-api';

const TITLES: Record<ImportKind, string> = {
  customers: 'customers',
  suppliers: 'suppliers',
  items: 'items',
  'opening-receivables': 'unpaid sales bills',
  'opening-payables': 'unpaid purchase bills',
  'opening-stock': 'opening stock',
  journals: 'journal entries',
};

const message = (e: unknown) =>
  e instanceof ApiClientError ? e.message : 'Something went wrong. Try again.';

/** The rows that were not accepted, as a file that can be fixed and uploaded again. */
export function failedCsv(result: ImportResult) {
  return toCsv(
    [...result.headers, 'Error'],
    result.rows
      .filter((r) => r.errors.length)
      .map((r) => [...result.headers.map((h) => r.values[h]), r.errors.join('; ')]),
  );
}

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportButton({ kind }: { kind: ImportKind }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const queryClient = useQueryClient();

  const sample = useMutation({
    mutationFn: () => importsApi.sample(kind),
    onSuccess: (blob) => saveBlob(`${kind}-sample.xlsx`, blob),
  });
  const run = useMutation({
    mutationFn: ({ picked, save }: { picked: File; save: boolean }) =>
      importsApi.run(kind, picked, save),
    onSuccess: (r) => {
      if (r.saved) void queryClient.invalidateQueries();
    },
  });
  const { reset } = run;

  const close = () => {
    setOpen(false);
    setFile(null);
    reset();
  };
  // Pages stay alive after leaving them: do not show an old import on return.
  useEffect(
    () => () => {
      setOpen(false);
      setFile(null);
      reset();
    },
    [reset],
  );

  const result = run.data;
  const bad = result?.rows.filter((r) => r.errors.length) ?? [];
  const error = run.error ?? sample.error;

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Upload className="h-4 w-4" />
        Import
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={`Import ${TITLES[kind]}`}
        description="Fill the sample file, upload it, check the result, then save."
        className="max-w-2xl"
      >
        <div className="space-y-4 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={sample.isPending}
            onClick={() => sample.mutate()}
          >
            {sample.isPending ? 'Preparing...' : 'Download sample file'}
          </Button>

          <label className="block">
            <span className="mb-1 block font-medium text-slate-700">
              Filled file (.xlsx or .csv, up to 500 rows)
            </span>
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={run.isPending}
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                setFile(picked);
                reset();
                if (picked) run.mutate({ picked, save: false });
              }}
            />
          </label>

          {run.isPending ? <p role="status">Checking the rows...</p> : null}
          {error ? (
            <p role="alert" className="text-red-600">
              {message(error)}
            </p>
          ) : null}

          {result ? (
            <div className="space-y-3">
              <p role="status" className="font-medium text-slate-900">
                {result.saved
                  ? `${result.ok} of ${result.total} ${
                      kind === 'journals'
                        ? 'rows saved as drafts. Open each entry and Post it.'
                        : 'saved. They are now being sent to accounting.'
                    }`
                  : `${result.ok} of ${result.total} rows are ready. Nothing is saved yet.`}
                {result.failed ? ` ${result.failed} have errors and are left out.` : ''}
              </p>
              {bad.length ? (
                <>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Row</th>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">What is wrong</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bad.map((r) => (
                          <tr key={r.row} className="border-t border-slate-100 align-top">
                            <td className="px-3 py-2">{r.row}</td>
                            <td className="px-3 py-2">{r.name}</td>
                            <td className="px-3 py-2 text-red-600">{r.errors.join('; ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => downloadCsv(`${kind}-errors.csv`, failedCsv(result))}
                  >
                    Download rows with errors
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button variant="outline" size="sm" onClick={close} disabled={run.isPending}>
              Close
            </Button>
            {result && !result.saved && result.ok > 0 && file ? (
              <Button
                size="sm"
                disabled={run.isPending}
                onClick={() => run.mutate({ picked: file, save: true })}
              >
                Save {result.ok} rows
              </Button>
            ) : null}
          </div>
        </div>
      </Dialog>
    </>
  );
}
