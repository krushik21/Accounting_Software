'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { browserApiClient, unwrapApiResponse } from '@/services/api/client/browser-api-client';

export interface DemoDataStatus {
  enabled: boolean;
  running: boolean;
  log: string[];
  error: string | null;
  finishedAt: string | null;
}

const KEY = ['demo-data'] as const;

/** Is "Load demo data" allowed on this server, and how far has a load got. */
export function useDemoData() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: KEY,
    queryFn: () =>
      unwrapApiResponse<DemoDataStatus>(browserApiClient.get('/proxy/demo-data/status')),
    refetchInterval: (q) => (q.state.data?.running ? 2000 : false),
  });
  const start = useMutation({
    mutationFn: () => unwrapApiResponse<DemoDataStatus>(browserApiClient.post('/proxy/demo-data')),
    onSuccess: (data) => qc.setQueryData(KEY, data),
  });

  // When a load finishes, every list, report and the overview must be read again.
  const wasRunning = useRef(false);
  const running = status.data?.running ?? false;
  useEffect(() => {
    if (wasRunning.current && !running) void qc.invalidateQueries();
    wasRunning.current = running;
  }, [running, qc]);

  return { status, start };
}
