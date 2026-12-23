'use client';

import { Building2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { hasPermission } from '@/lib/permissions';
import { useAuthContext } from '@/providers/AuthProvider';
import { ApiClientError } from '@/services/api/api-error';
import { useCurrentCompany } from '../hooks/useCompany';
import { CompanyDetailsView } from './CompanyDetailsView';
import { CompanySetupForm } from './CompanySetupForm';
import { setupRoute } from './CompanySetupFlow';

export function CompaniesModule() {
  const router = useRouter();
  const { user } = useAuthContext();
  const canManage = hasPermission(user?.role, 'company:manage');
  const { data: company, isLoading, error, refetch } = useCurrentCompany();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Company Settings"
          description="Manage your organization profile, GST registration, and accounting sync."
        />
        <LoadingState label="Loading company profile..." />
      </div>
    );
  }

  if (error) {
    const apiErr = error instanceof ApiClientError ? error : null;
    return (
      <div className="space-y-6">
        <PageHeader
          title="Company Settings"
          description="Manage your organization profile, GST registration, and accounting sync."
        />
        <ErrorState
          message={apiErr?.message ?? 'Failed to load company profile.'}
          correlationId={apiErr?.correlationId}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Settings"
        description={
          company
            ? 'Tap the company card to inspect legal details or update address and contact info.'
            : 'Set up your company to initialize the chart of accounts and GST ledgers.'
        }
      />

      {company ? (
        <CompanyDetailsView company={company} canEdit={canManage} />
      ) : canManage ? (
        <CompanySetupForm onCreated={(created) => router.push(setupRoute(created.id))} />
      ) : (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="Company not set up yet"
          description="Ask an administrator to complete the initial company setup."
        />
      )}
    </div>
  );
}
