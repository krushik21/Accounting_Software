import { formatINR } from '@/lib/currency';
import { cn } from '@/lib/utils';

export interface CurrencyDisplayProps {
  amount: number | string | null | undefined;
  compact?: boolean;
  className?: string;
}

export function CurrencyDisplay({ amount, compact = false, className }: CurrencyDisplayProps) {
  return (
    <span className={cn('font-medium tabular-nums', className)}>
      {formatINR(amount, { compact })}
    </span>
  );
}
