import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const show = () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(
    <ConfirmDialog open title="Delete draft?" confirmLabel="Delete draft" onConfirm={onConfirm} onClose={onClose}>
      It cannot be brought back.
    </ConfirmDialog>,
  );
  return { onConfirm, onClose };
};

describe('confirm dialog', () => {
  it('does nothing on Cancel', () => {
    const { onConfirm, onClose } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('goes ahead and closes on the action button', () => {
    const { onConfirm, onClose } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalled();
  });
});
