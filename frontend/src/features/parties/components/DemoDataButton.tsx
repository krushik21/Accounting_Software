'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ApiClientError } from '@/services/api/api-error';
import { partiesApi } from '../services/parties-api';

/** Testing only: shown when the server has DEMO_DATA=true, so it never appears in production. */
export function DemoDataButton() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['demo-parties'],
    queryFn: () => partiesApi.demoStatus(),
    retry: false,
  });
  const { mutate, reset, isPending, data: added, error } = useMutation({
    mutationFn: () => partiesApi.addDemoData(),
    onSettled: () => queryClient.invalidateQueries(),
  });
  // Pages stay alive after leaving them: do not show an old result on return.
  useEffect(() => () => reset(), [reset]);

  if (!data?.enabled) return null;
  return (
    <>
      {added ? (
        <span role="status" className="text-xs text-slate-600">
          Added {added.customers} customers, {added.suppliers} suppliers, {added.items} items
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs text-red-600">
          {error instanceof ApiClientError ? error.message : 'Could not add demo data'}
        </span>
      ) : null}
      <Button variant="outline" size="sm" disabled={isPending} onClick={() => mutate()}>
        {isPending ? 'Adding...' : 'Add Demo Data'}
      </Button>
    </>
  );
}
