'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { ImportButton } from '@/features/imports/ImportButton';
import { DemoDataButton } from '@/features/parties/components/DemoDataButton';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { useAuthContext } from '@/providers/AuthProvider';
import { AttributesTab } from './AttributesTab';
import { HsnTab } from './HsnTab';
import { ItemsTab } from './ItemsTab';

type ItemsSection = 'items' | 'hsn' | 'attributes';

const SECTIONS: { id: ItemsSection; label: string }[] = [
  { id: 'items', label: 'Items' },
  { id: 'hsn', label: 'HSN / SAC Codes' },
  { id: 'attributes', label: 'Variant Attributes' },
];

export function ItemsModule() {
  const [section, setSection] = useState<ItemsSection>('items');
  const { user } = useAuthContext();
  const canEdit = hasPermission(user?.role, 'masters:write');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Items & HSN"
        description="Manage goods, services, HSN/SAC GST rates, and variant attributes."
        actions={
          <>
            {canEdit && section === 'items' ? <ImportButton kind="items" /> : null}
            <DemoDataButton />
          </>
        }
      />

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

      {section === 'items' ? <ItemsTab canEdit={canEdit} /> : null}
      {section === 'hsn' ? <HsnTab canEdit={canEdit} /> : null}
      {section === 'attributes' ? <AttributesTab canEdit={canEdit} /> : null}
    </div>
  );
}
