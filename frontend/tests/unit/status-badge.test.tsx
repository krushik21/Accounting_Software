import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '@/components/common/StatusBadge';

describe('StatusBadge', () => {
  it('maps sync and document statuses to readable labels', () => {
    const { getByText } = render(
      <div>
        <StatusBadge status="SUCCESS" />
        <StatusBadge status="PENDING" />
        <StatusBadge status="FAILED" />
        <StatusBadge status="SUBMITTED" />
      </div>,
    );

    expect(getByText('Synced')).toBeInTheDocument();
    expect(getByText('Pending')).toBeInTheDocument();
    expect(getByText('Failed')).toBeInTheDocument();
    expect(getByText('Submitted')).toBeInTheDocument();
  });

  it('supports custom label override', () => {
    const { getByText } = render(<StatusBadge status="PENDING" label="Phase 2" />);
    expect(getByText('Phase 2')).toBeInTheDocument();
  });
});
