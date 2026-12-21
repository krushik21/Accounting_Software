import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Trash2 } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IconButton } from '@/components/ui/icon-button';

describe('IconButton', () => {
  afterEach(cleanup);

  it('has a name, a tooltip and a real tap target', () => {
    const onClick = vi.fn();
    render(<IconButton label="Remove line" icon={Trash2} variant="danger" onClick={onClick} />);
    const b = screen.getByRole('button', { name: 'Remove line' });
    expect(b).toHaveAttribute('title', 'Remove line');
    expect(b).toHaveAttribute('type', 'button');
    expect(b.className).toContain('h-9');
    expect(b.className).toContain('w-9');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('small size is still 32px and a disabled one does not fire', () => {
    const onClick = vi.fn();
    render(<IconButton label="Edit" icon={Trash2} size="sm" disabled onClick={onClick} />);
    const b = screen.getByRole('button', { name: 'Edit' });
    expect(b.className).toContain('h-8');
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });
});
