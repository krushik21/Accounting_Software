'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import { KINDS, SIDE_COPY } from '../config';
import type { Side } from '../types';
import { DocList } from './DocList';

export function TradeModule({ side }: { side: Side }) {
  const kinds = KINDS[side];
  const [key, setKey] = useState(kinds[0]!.key);
  const kind = kinds.find((k) => k.key === key) ?? kinds[0]!;
  const copy = SIDE_COPY[side];
  return (
    <div className="space-y-6">
      <PageHeader title={copy.title} description={copy.description} />
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {kinds.map((k) => (
          <button
            key={k.key}
            type="button"
            onClick={() => setKey(k.key)}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              key === k.key
                ? 'bg-blue-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
            )}
          >
            {k.tab}
          </button>
        ))}
      </div>
      <DocList key={kind.path} kind={kind} />
    </div>
  );
}
