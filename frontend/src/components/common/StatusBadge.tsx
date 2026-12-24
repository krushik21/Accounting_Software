import { Badge, type BadgeProps } from '@/components/ui/badge';

type StatusVariant = NonNullable<BadgeProps['variant']>;

const STATUS_STYLE_MAP: Record<string, { label: string; variant: StatusVariant }> = {
  SUCCESS: { label: 'Synced', variant: 'success' },
  READY: { label: 'Ready', variant: 'success' },
  SUBMITTED: { label: 'Submitted', variant: 'default' },
  PAID: { label: 'Paid', variant: 'success' },
  ACTIVE: { label: 'Active', variant: 'success' },
  PENDING: { label: 'Pending', variant: 'warning' },
  RECEIVED: { label: 'Received', variant: 'success' },
  DELIVERED: { label: 'Delivered', variant: 'success' },
  PARTIALLY_RECEIVED: { label: 'Partially received', variant: 'warning' },
  PARTIALLY_DELIVERED: { label: 'Partially delivered', variant: 'warning' },
  CLOSED: { label: 'Closed', variant: 'default' },
  PARTIALLY_PAID: { label: 'Partially paid', variant: 'warning' },
  UNPAID: { label: 'Unpaid', variant: 'warning' },
  PARTIAL: { label: 'Partially paid', variant: 'warning' },
  DRAFT: { label: 'Draft', variant: 'neutral' },
  INACTIVE: { label: 'Inactive', variant: 'neutral' },
  FAILED: { label: 'Failed', variant: 'danger' },
  IN_PROGRESS: { label: 'Syncing', variant: 'warning' },
  PROCESSING: { label: 'Syncing', variant: 'warning' },
  RETRY_REQUIRED: { label: 'Retry needed', variant: 'danger' },
  CANCELLED: { label: 'Cancelled', variant: 'danger' },
  OVERDUE: { label: 'Overdue', variant: 'danger' },
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

/** The words for a status everywhere it is written out (badges, filters, pick-lists): never abbreviated. */
export function statusLabel(status: string): string {
  return (
    STATUS_STYLE_MAP[status.toUpperCase()]?.label ??
    status.charAt(0).toUpperCase() + status.slice(1).toLowerCase().replace(/_/g, ' ')
  );
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const mapped = STATUS_STYLE_MAP[status.toUpperCase()] ?? {
    label: statusLabel(status),
    variant: 'neutral' as StatusVariant,
  };

  return (
    <Badge variant={mapped.variant} className={className}>
      {label ?? mapped.label}
    </Badge>
  );
}
