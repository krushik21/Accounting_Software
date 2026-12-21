import type { ReactNode } from 'react';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';

/** Pages that come before a company is chosen: no sidebar, only the sign-out button. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
