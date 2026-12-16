'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { CompanyBankAccountsSection } from '@/features/companies/components/CompanyBankAccountsSection';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { useAuthContext } from '@/providers/AuthProvider';
import { MasterListsTab } from './MasterListsTab';
import { MastersSettingsTab } from './MastersSettingsTab';
import { PaymentTermsTab } from './PaymentTermsTab';
import { ReadinessBanner } from './ReadinessBanner';

type MastersSection = 'lists' | 'bank-accounts' | 'payment-terms' | 'settings';

const SECTIONS: { id: MastersSection; label: string }[] = [
  { id: 'lists', label: 'Master Lists & Readiness' },
  { id: 'bank-accounts', label: 'Bank Accounts' },
  { id: 'payment-terms', label: 'Payment Terms' },
  { id: 'settings', label: 'Settings & Print Details' },
];

export function MastersModule() {
  const [section, setSection] = useState<MastersSection>('lists');
  const { user } = useAuthContext();
  const canEdit = hasPermission(user?.role, 'masters:write');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Default Masters & Settings"
        description="Manage accounting groups, UOMs, warehouses, payment terms, payment modes, and invoice print defaults."
      />

      <ReadinessBanner canEdit={canEdit} />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {SECTIONS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              section === tab.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'lists' ? <MasterListsTab canEdit={canEdit} /> : null}
      {section === 'bank-accounts' ? <CompanyBankAccountsSection canEdit={canEdit} /> : null}
      {section === 'payment-terms' ? <PaymentTermsTab canEdit={canEdit} /> : null}
      {section === 'settings' ? <MastersSettingsTab canEdit={canEdit} /> : null}
    </div>
  );
}
