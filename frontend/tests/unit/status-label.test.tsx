import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBadge, statusLabel } from '@/components/common/StatusBadge';

describe('status words', () => {
  afterEach(cleanup);

  it('never abbreviates partial statuses', () => {
    expect(statusLabel('PARTIALLY_DELIVERED')).toBe('Partially delivered');
    expect(statusLabel('PARTIALLY_RECEIVED')).toBe('Partially received');
    expect(statusLabel('PARTIALLY_PAID')).toBe('Partially paid');
    expect(statusLabel('SOMETHING_NEW')).toBe('Something new');
  });

  it('the badge shows the same words', () => {
    render(<StatusBadge status="PARTIALLY_DELIVERED" />);
    expect(screen.getByText('Partially delivered')).toBeInTheDocument();
  });
});
