import { LoadingState } from '@/components/feedback/LoadingState';

export default function GlobalLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <LoadingState label="Loading workspace..." className="w-full max-w-sm" />
    </div>
  );
}
