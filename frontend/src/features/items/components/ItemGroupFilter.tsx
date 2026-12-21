'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';

interface Group {
  id: string;
  name: string;
}

/** Multi-select dropdown used to filter the item list by item group. */
export function ItemGroupFilter({
  groups,
  selectedIds,
  onChange,
}: {
  groups: Group[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 min-w-44 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
      >
        <span className="truncate">
          {selectedIds.length === 0
            ? 'All Groups'
            : selectedIds.length === 1
              ? (groups.find((g) => g.id === selectedIds[0])?.name ?? '1 Group')
              : `${selectedIds.length} Groups`}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open ? (
        <div className="absolute left-0 z-30 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <div className="mb-1 flex items-center justify-between border-b border-slate-100 px-2 pb-1.5">
            <span className="text-xs font-semibold text-slate-500">Select Item Groups</span>
            {selectedIds.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  onChange([]);
                }}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                Clear
              </button>
            ) : null}
          </div>
          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            {groups.map((g) => {
              const checked = selectedIds.includes(g.id);
              return (
                <label
                  key={g.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-blue-50/60"
                >
                  <Checkbox
                    checked={checked}
                    onChange={() => {
                      onChange(
                        checked ? selectedIds.filter((id) => id !== g.id) : [...selectedIds, g.id],
                      );
                    }}
                  />
                  <span className="truncate">{g.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
