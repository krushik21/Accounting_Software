'use client';

import { ErrorState } from '@/components/feedback/ErrorState';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <ErrorState
        title="Something went wrong"
        message={error.message || 'An unexpected error occurred while rendering this page.'}
        onRetry={reset}
        className="w-full max-w-md bg-white"
      />
    </div>
  );
}
