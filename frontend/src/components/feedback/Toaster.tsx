'use client';

import { IconButton } from '@/components/ui/icon-button';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dismissToast, subscribeToasts, type ToastItem } from '@/lib/toast';

const STYLE = {
  error: 'border-red-200 bg-red-50 text-red-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  info: 'border-blue-200 bg-blue-50 text-blue-800',
} as const;

const ICON = { error: AlertCircle, success: CheckCircle2, info: Info } as const;

/** Mounted once in AppProvider. Toasts appear top-right above drawers and dialogs. */
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => subscribeToasts(setItems), []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-4 right-4 z-[200] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {items.map((t) => {
        const Icon = ICON[t.kind];
        return (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto rounded-lg border px-3 py-2.5 text-sm shadow-lg ${STYLE[t.kind]}`}
          >
            <div className="flex items-start gap-2">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">{t.title}</p>
                {t.lines.length > 0 ? (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                    {t.lines.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                ) : null}
                {t.reference ? (
                  <p className="mt-1 text-[11px] opacity-70">Reference: {t.reference}</p>
                ) : null}
              </div>
              <IconButton
                size="sm"
                label="Dismiss"
                icon={X}
                onClick={() => dismissToast(t.id)}
                className="-mt-1 -mr-1 text-current opacity-60 hover:bg-black/5 hover:text-current hover:opacity-100"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
