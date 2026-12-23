import { MastersModule } from '@/features/masters/components/MastersModule';

/**
 * RouteGuard holds this page back until it knows the person's role, so Next cannot check it for
 * instant navigation. That is intended: skip the check instead of rendering the page unguarded.
 */
export const instant = false;

export default function MastersPage() {
  return <MastersModule />;
}
