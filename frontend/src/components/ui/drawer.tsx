'use client';

import { X } from 'lucide-react';
import * as React from 'react';
import { DiscardBar } from '@/components/ui/discard-bar';
import { useOverlay } from '@/hooks/useOverlay';
import { cn } from '@/lib/utils';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** md = 28rem, lg = 36rem (default), xl = 48rem */
  size?: 'md' | 'lg' | 'xl';
  /** When true, closing asks the user to confirm discarding changes. */
  isDirty?: boolean;
}

const SIZE: Record<NonNullable<DrawerProps['size']>, string> = {
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-3xl',
};

/**
 * Right-side panel for data entry forms with MORE than 3 fields.
 * Pair with <DrawerForm> so the footer (Save / Cancel) stays pinned while the body scrolls.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  size = 'lg',
  isDirty = false,
}: DrawerProps) {
  const titleId = React.useId();
  const ref = React.useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = React.useState(false);

  const requestClose = React.useCallback(() => {
    if (isDirty) setConfirming(true);
    else onClose();
  }, [isDirty, onClose]);

  // Reset the discard prompt whenever the panel closes (state adjusted during render).
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setConfirming(false);
  }

  useOverlay(open, requestClose, ref);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'flex h-full w-full flex-col border-l border-slate-200 bg-white shadow-2xl outline-none',
          SIZE[size],
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id={titleId} className="text-base font-semibold text-slate-900">
              {title}
            </h2>
            {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close panel"
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        {children}
        {confirming ? <DiscardBar onKeep={() => setConfirming(false)} onDiscard={onClose} /> : null}
      </div>
    </div>
  );
}

/** <form> that fills the drawer: scrolling body + pinned footer. */
export function DrawerForm({
  onSubmit,
  body,
  footer,
}: {
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  body: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">{body}</div>
      <div className="border-t border-slate-200 bg-white px-6 py-3 [&>div]:border-t-0 [&>div]:pt-0">
        {footer}
      </div>
    </form>
  );
}
