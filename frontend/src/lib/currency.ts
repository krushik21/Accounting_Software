const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(
  value: number | string | null | undefined,
  options?: { compact?: boolean },
): string {
  if (value === null || value === undefined || value === '') {
    return '₹0.00';
  }
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(numeric)) {
    return '₹0.00';
  }
  return options?.compact ? inrCompactFormatter.format(numeric) : inrFormatter.format(numeric);
}
