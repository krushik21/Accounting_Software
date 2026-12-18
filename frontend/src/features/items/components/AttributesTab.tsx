'use client';

import { Download, RefreshCw, Tags } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError } from '@/services/api/api-error';
import {
  useImportDefaultAttributes,
  useItemAttributes,
  useRetryAttributeSync,
} from '../hooks/useItems';

export function AttributesTab({ canEdit }: { canEdit: boolean }) {
  const { data: attributes, isLoading, error, refetch } = useItemAttributes();
  const importMutation = useImportDefaultAttributes();
  const retryMutation = useRetryAttributeSync();

  const apiErr = error instanceof ApiClientError ? error : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Tags className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Item Attributes (Variants)</CardTitle>
              <CardDescription>
                Attributes such as Colour and Size used for main items with variants.
              </CardDescription>
            </div>
          </div>

          {canEdit ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => importMutation.mutate()}
              disabled={importMutation.isPending}
            >
              <Download className="h-4 w-4" />
              {importMutation.isPending ? 'Loading...' : 'Load Default Attributes'}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <LoadingState label="Loading attributes..." className="border-0 py-8" />
        ) : apiErr ? (
          <ErrorState
            message={apiErr.message}
            correlationId={apiErr.correlationId}
            onRetry={() => void refetch()}
          />
        ) : !attributes || attributes.length === 0 ? (
          <EmptyState
            icon={<Tags className="h-5 w-5" />}
            title="No attributes configured"
            description="Load default Colour and Size attributes for garment/textile variants."
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {attributes.map((attr) => (
              <div
                key={attr.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{attr.name}</span>
                    <StatusBadge status={attr.syncStatus} />
                    {!attr.isActive ? <StatusBadge status="INACTIVE" /> : null}
                  </div>
                  <p className="text-xs text-slate-500">
                    {attr.numericValues
                      ? `Numeric range: ${attr.fromRange ?? 0} to ${attr.toRange ?? 0} (step ${attr.increment ?? 1})`
                      : `Values: ${(attr.values ?? []).map((v) => v.value).join(', ') || 'None'}`}
                  </p>
                </div>

                {canEdit && attr.syncStatus === 'FAILED' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => retryMutation.mutate(attr.id)}
                    disabled={retryMutation.isPending}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Sync
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
