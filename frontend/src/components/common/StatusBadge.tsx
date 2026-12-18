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
  PARTIALLY_RECEIVED: { label: 'Part received', variant: 'warning' },
  PARTIALLY_DELIVERED: { label: 'Part delivered', variant: 'warning' },
  PARTIALLY_PAID: { label: 'Part paid', variant: 'warning' },
  PARTIAL: { label: 'Partial', variant: 'warning' },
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

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const normalized = status.toUpperCase();
  const mapped = STATUS_STYLE_MAP[normalized] ?? {
    label: status.charAt(0).toUpperCase() + status.slice(1).toLowerCase().replace(/_/g, ' '),
    variant: 'neutral' as StatusVariant,
  };

  return (
    <Badge variant={mapped.variant} className={className}>
      {label ?? mapped.label}
    </Badge>
  );
}
