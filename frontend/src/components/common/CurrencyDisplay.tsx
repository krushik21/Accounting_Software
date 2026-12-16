import { formatINR } from '@/lib/currency';
import { cn } from '@/lib/utils';

export interface CurrencyDisplayProps {
  amount: number | string | null | undefined;
  compact?: boolean;
  className?: string;
}

export function CurrencyDisplay({ amount, compact = false, className }: CurrencyDisplayProps) {
  return <span className={cn('tabular-nums font-medium', className)}>{formatINR(amount, { compact })}</span>;
}
