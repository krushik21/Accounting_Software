'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/services/api/api-error';
import { useDeleteCompany } from '../hooks/useCompany';
import type { Company } from '../types/company.types';

/**
 * Deleting a company: the name is typed again, so it is never done by a slip. The server refuses a
 * company that already has saved records, and says so; that answer is shown here in its own words.
 */
export function DeleteCompanyDialog({
  company,
  open,
  onClose,
  onDeleted,
}: {
  company: Company;
  open: boolean;
  onClose: () => void;
  /** Called once the company is gone, so the screen behind can close its own panels. */
  onDeleted?: () => void;
}) {
  const [typed, setTyped] = useState('');
  const remove = useDeleteCompany();
  const matches = typed.trim().toLowerCase() === company.name.trim().toLowerCase();
  const problem =
    remove.error instanceof ApiClientError
      ? remove.error.message
      : remove.error
        ? 'Could not delete the company. Try again.'
        : null;

  const close = () => {
    setTyped('');
    remove.reset();
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Delete ${company.name}?`}
      description="This removes the company from the app and cannot be undone."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!matches) return;
          remove.mutate(typed, {
            onSuccess: () => {
              // The page stays alive behind the list: leave no open dialog or typed name on it.
              setTyped('');
              remove.reset();
              onDeleted?.();
            },
          });
        }}
        noValidate
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>
            It only works while nothing has been saved in the company: no items, parties or
            documents.
          </li>
          <li>
            Its ERPNext site is not deleted. Whoever looks after ERPNext removes it if it is not
            needed.
          </li>
        </ul>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-company-name">Type the company name to confirm</Label>
          <Input
            id="confirm-company-name"
            autoComplete="off"
            placeholder={company.name}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        {problem ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {problem}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={close} disabled={remove.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={!matches || remove.isPending}>
            {remove.isPending ? 'Deleting…' : 'Delete Company'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
