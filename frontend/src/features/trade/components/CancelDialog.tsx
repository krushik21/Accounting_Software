'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

/** Cancelling needs a reason (kept on the document for the audit trail). */
export function CancelDialog({
  open,
  title,
  description,
  isLoading,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  isLoading?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const bad = reason.trim().length < 3;
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description}>
      <div className="mt-4 space-y-1.5">
        <label htmlFor="cancel-reason" className="text-sm font-medium text-slate-700">
          Reason <span className="text-red-600">*</span>
        </label>
        <Textarea
          id="cancel-reason"
          value={reason}
          maxLength={500}
          placeholder="Why is it being cancelled? (kept for audit)"
          onChange={(e) => setReason(e.target.value)}
        />
        {touched && bad ? (
          <p className="text-xs text-red-600">Write at least 3 characters.</p>
        ) : null}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={isLoading}>
          Keep it
        </Button>
        <Button
          variant="destructive"
          disabled={isLoading}
          onClick={() => {
            setTouched(true);
            if (!bad) onConfirm(reason.trim());
          }}
        >
          {isLoading ? 'Cancelling...' : 'Cancel document'}
        </Button>
      </div>
    </Dialog>
  );
}
