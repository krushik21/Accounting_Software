'use client';

import { CheckCircle2, Clock, Download, AlertCircle } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError } from '@/services/api/api-error';
import { useImportDefaultLists, useReadiness } from '../hooks/useMasters';

export function ReadinessBanner({ canEdit }: { canEdit: boolean }) {
  const { data: readiness, isLoading } = useReadiness();
  const importMutation = useImportDefaultLists();

  if (isLoading || !readiness) {
    return null;
  }

  const importError =
    importMutation.error instanceof ApiClientError ? importMutation.error : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle>Accounting Readiness</CardTitle>
              <StatusBadge
                status={readiness.ready ? 'READY' : 'PENDING'}
                label={readiness.ready ? 'All Ready' : 'Setup Incomplete'}
              />
            </div>
            <CardDescription className="mt-1">
              Verify all default masters, bank accounts, and payment modes are synced before
              recording transactions.
            </CardDescription>
          </div>

          {canEdit ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => importMutation.mutate()}
              disabled={importMutation.isPending}
            >
              <Download className="h-4 w-4" />
              {importMutation.isPending ? 'Importing...' : 'Import ERPNext Defaults'}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {importError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{importError.message}</span>
          </div>
        ) : null}

        {importMutation.isSuccess ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            Default groups, territories, and UOMs imported successfully.
          </div>
        ) : null}

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {readiness.items.map((item) => (
            <div
              key={item.key}
              className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3"
            >
              {item.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">{item.label}</p>
                {item.detail ? (
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{item.detail}</p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
