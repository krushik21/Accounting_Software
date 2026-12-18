import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '@/components/ui/dialog';
import { Drawer, DrawerForm } from '@/components/ui/drawer';

describe('Drawer', () => {
  it('renders an accessible side panel and closes on Escape when clean', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Add Item">
        <DrawerForm
          onSubmit={(e) => e.preventDefault()}
          body={<input aria-label="name" />}
          footer={<button>Save</button>}
        />
      </Drawer>,
    );
    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before discarding a dirty form, and keeps editing on "Keep editing"', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Edit" isDirty>
        <div>body</div>
      </Drawer>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('locks body scroll while open and restores it after', () => {
    const { rerender } = render(
      <Drawer open onClose={() => {}} title="T">
        <div />
      </Drawer>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    rerender(
      <Drawer open={false} onClose={() => {}} title="T">
        <div />
      </Drawer>,
    );
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});

describe('Dialog', () => {
  it('uses a unique title id and closes on backdrop click', () => {
    const onClose = vi.fn();
    const { container } = render(
      <>
        <Dialog open onClose={onClose} title="One">
          <p>a</p>
        </Dialog>
        <Dialog open onClose={() => {}} title="Two">
          <p>b</p>
        </Dialog>
      </>,
    );
    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs[0].getAttribute('aria-labelledby')).not.toBe(
      dialogs[1].getAttribute('aria-labelledby'),
    );
    fireEvent.mouseDown(container.firstElementChild as Element);
    expect(onClose).toHaveBeenCalled();
  });

  it('traps Tab inside the dialog', () => {
    render(
      <Dialog open onClose={() => {}} title="T">
        <input aria-label="first" />
        <input aria-label="last" />
      </Dialog>,
    );
    const last = screen.getByLabelText('last');
    const closeBtn = screen.getByRole('button', { name: 'Close dialog' });
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
  });
});
