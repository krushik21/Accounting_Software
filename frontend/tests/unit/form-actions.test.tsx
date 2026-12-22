import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FormActions } from '@/components/forms/FormActions';

describe('FormActions problems', () => {
  afterEach(cleanup);

  it('lists what stops the save above the buttons, in an alert', () => {
    render(
      <FormActions
        submitLabel="Save as draft"
        disabled
        problems={[
          'Line 2 (SHIRT-CTN-BLU-M): None in stock in Ring Road Godown. Remove this line, or receive the goods first.',
        ]}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('One thing to fix before saving');
    expect(alert).toHaveTextContent('Line 2 (SHIRT-CTN-BLU-M)');
    expect(screen.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
  });

  it('shows nothing when all is well, and caps a long list', () => {
    const { rerender } = render(<FormActions />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    rerender(<FormActions problems={['a', 'b', 'c', 'd', 'e', 'f']} />);
    expect(screen.getByRole('alert')).toHaveTextContent('6 things to fix before saving');
    expect(screen.getByRole('alert')).toHaveTextContent('and 2 more');
  });
});
