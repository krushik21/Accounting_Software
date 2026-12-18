'use client';

import { useEffect } from 'react';
import { toast } from '@/lib/toast';
import { ApiClientError } from '@/services/api/api-error';

/**
 * Shows a failed save as a toast (the server's message, each detail, and a reference id) instead of
 * a box inside the form. Field-level problems are still marked on the fields themselves by
 * applyServerFieldErrors. Renders nothing; keep one in every form that saves to the API.
 */
export function ErrorBanner({ error }: { error: unknown }) {
  useEffect(() => {
    if (error instanceof ApiClientError) toast.fromError(error);
  }, [error]);
  return null;
}
