import { formatDate, formatDateTime } from '@/lib/date';
import { cn } from '@/lib/utils';

export interface DateDisplayProps {
  value: string | Date | null | undefined;
  includeTime?: boolean;
  className?: string;
}

export function DateDisplay({ value, includeTime = false, className }: DateDisplayProps) {
  return (
    <span className={cn('tabular-nums text-slate-600', className)}>
      {includeTime ? formatDateTime(value) : formatDate(value)}
    </span>
  );
}
