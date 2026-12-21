'use client';

import { X } from 'lucide-react';
import * as React from 'react';
import { DiscardBar } from '@/components/ui/discard-bar';
import { useOverlay } from '@/hooks/useOverlay';
import { cn } from '@/lib/utils';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  /** When true, closing asks the user to confirm discarding changes. */
  isDirty?: boolean;
}

/**
 * Centered modal for SHORT forms (1–3 fields) and confirmations.
 * Use <Drawer> for anything longer.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
  isDirty = false,
}: DialogProps) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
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
          'relative flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl outline-none',
          className,
        )}
      >
        <div className="flex-1 overflow-y-auto p-6">
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close dialog"
            className="absolute top-4 right-4 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="mb-4 pr-6">
            <h2 id={titleId} className="text-base font-semibold text-slate-900">
              {title}
            </h2>
            {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
          </div>
          {children}
        </div>
        {confirming ? <DiscardBar onKeep={() => setConfirming(false)} onDiscard={onClose} /> : null}
      </div>
    </div>
  );
}
