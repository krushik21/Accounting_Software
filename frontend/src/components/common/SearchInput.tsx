'use client';

import { IconButton } from '@/components/ui/icon-button';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  className,
}: SearchInputProps) {
  return (
    <div className={cn('relative w-full sm:max-w-xs', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="pr-8 pl-9"
      />
      {value ? (
        <IconButton
          size="sm"
          label="Clear search"
          icon={X}
          onClick={() => onChange('')}
          className="absolute top-1/2 right-0.5 h-7 w-7 -translate-y-1/2 text-slate-400"
        />
      ) : null}
    </div>
  );
}
