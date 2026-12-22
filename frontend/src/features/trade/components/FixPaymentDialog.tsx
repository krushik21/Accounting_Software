'use client';

import { useState } from 'react';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { plainSyncError } from '@/lib/sync-error';
import { ApiClientError } from '@/services/api/api-error';
import type { DocKind } from '../config';
import { PAYMENT_MODES } from '../forms/PaymentDocForm';
import { useFixPaymentDetails } from '../hooks';
import { useLookups } from '../lookups';
import type { TradeDoc } from '../types';

/**
 * Accounting refused this receipt / payment (most often: no reference number or date on a bank
 * entry). The amount and what it settles stay; only how it was paid can be corrected here, then it
 * is sent again.
 */
export function FixPaymentDialog({
  kind,
  doc,
  onClose,
}: {
  kind: DocKind;
  doc: TradeDoc;
  onClose: () => void;
}) {
  const lk = useLookups(kind.side);
  const fix = useFixPaymentDetails(kind);
  const [f, setF] = useState({
    mode: doc.modeOfPayment ?? 'Bank Transfer',
    bankId: doc.bankAccountId ?? '',
    ref: doc.referenceNo ?? '',
    refDate: (doc.referenceDate ?? '').slice(0, 10),
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<ApiClientError | null>(null);
  const bank = f.mode !== 'Cash';
  const set = (k: keyof typeof f, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrs((p) => ({ ...p, [k]: '' }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const errors: Record<string, string> = {};
    if (bank && !f.bankId) errors.bankId = 'Select the bank account';
    if (bank && !f.ref.trim()) errors.ref = 'Enter the cheque number, UTR or UPI reference';
    if (bank && !f.refDate) errors.refDate = 'Enter the date on the cheque or transfer';
    setErrs(errors);
    if (Object.keys(errors).length) return;
    fix.mutate(
      {
        id: doc.id,
        modeOfPayment: f.mode,
        bankAccountId: bank ? f.bankId : null,
        referenceNo: f.ref.trim() || null,
        referenceDate: f.refDate || null,
      },
      {
        onSuccess: onClose,
        onError: (er) => setServerError(er instanceof ApiClientError ? er : null),
      },
    );
  };

  return (
    <Drawer
      open
      onClose={onClose}
      size="md"
      title={`Correct ${doc.code}`}
      description="Accounting did not accept this. Fix how it was paid; the amount and what it settles stay the same."
    >
      <DrawerForm
        onSubmit={submit}
        body={
          <>
            <ErrorBanner error={serverError} />
            {doc.syncError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {plainSyncError(doc.syncError)}
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Mode" htmlFor="fix-mode">
                <Select id="fix-mode" value={f.mode} onChange={(e) => set('mode', e.target.value)}>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </FormField>
              {bank ? (
                <FormField label="Bank account" htmlFor="fix-bank" required error={errs.bankId}>
                  <Select
                    id="fix-bank"
                    value={f.bankId}
                    onChange={(e) => set('bankId', e.target.value)}
                  >
                    <option value="">Select bank account</option>
                    {lk.banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.accountName} · {b.bankName}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : null}
              <FormField
                label="Reference no."
                htmlFor="fix-ref"
                required={bank}
                error={errs.ref}
                description="Cheque no., UTR or UPI reference"
              >
                <Input id="fix-ref" value={f.ref} onChange={(e) => set('ref', e.target.value)} />
              </FormField>
              <FormField
                label="Reference date"
                htmlFor="fix-refdate"
                required={bank}
                error={errs.refDate}
              >
                <Input
                  id="fix-refdate"
                  type="date"
                  value={f.refDate}
                  onChange={(e) => set('refDate', e.target.value)}
                />
              </FormField>
            </div>
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            submitLabel="Correct and send again"
            isSubmitting={fix.isPending}
            problems={[...new Set(Object.values(errs).filter(Boolean))]}
          />
        }
      />
    </Drawer>
  );
}
