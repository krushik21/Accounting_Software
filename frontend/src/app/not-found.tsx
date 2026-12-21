import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { APP_ROUTES } from '@/constants/routes';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center">
      <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
        404
      </span>
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        The accounting page you requested does not exist or has been moved.
      </p>
      <Link href={APP_ROUTES.DASHBOARD} className="mt-6">
        <Button>Return to Dashboard</Button>
      </Link>
    </div>
  );
}
