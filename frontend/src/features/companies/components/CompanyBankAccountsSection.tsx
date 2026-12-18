'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Landmark, Pencil, Plus, RefreshCw, Star } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { allowAlphanumericUpperOnly, allowDigitsOnly } from '@/lib/input-sanitizers';
import { maskAccountNumber } from '@/lib/validators/india';
import { ApiClientError } from '@/services/api/api-error';
import {
  useCompanyBankAccounts,
  useCreateBankAccount,
  useRetryBankAccountSync,
  useUpdateBankAccount,
} from '../hooks/useCompany';
import { bankAccountSchema, type BankAccountFormValues } from '../schemas/company.schema';
import type { CompanyBankAccount } from '../types/company.types';

export interface CompanyBankAccountsSectionProps {
  canEdit: boolean;
}

export function CompanyBankAccountsSection({ canEdit }: CompanyBankAccountsSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CompanyBankAccount | null>(null);

  const { data: accounts, isLoading, error, refetch } = useCompanyBankAccounts();
  const createMutation = useCreateBankAccount();
  const updateMutation = useUpdateBankAccount();
  const retryMutation = useRetryBankAccountSync();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<BankAccountFormValues>({
    resolver: zodResolver(bankAccountSchema),
    defaultValues: {
      bankName: '',
      accountName: '',
      accountNumber: '',
      confirmAccountNumber: '',
      ifsc: '',
      branch: '',
      isDefault: false,
    },
  });

  const openCreateModal = () => {
    setEditingAccount(null);
    createMutation.reset();
    updateMutation.reset();
    reset({
      bankName: '',
      accountName: '',
      accountNumber: '',
      confirmAccountNumber: '',
      ifsc: '',
      branch: '',
      isDefault: (accounts?.length ?? 0) === 0,
    });
    setModalOpen(true);
  };

  const openEditModal = (account: CompanyBankAccount) => {
    setEditingAccount(account);
    createMutation.reset();
    updateMutation.reset();
    reset({
      bankName: account.bankName,
      accountName: account.accountName,
      accountNumber: account.accountNumber,
      confirmAccountNumber: account.accountNumber,
      ifsc: account.ifsc,
      branch: account.branch ?? '',
      isDefault: account.isDefault,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingAccount(null);
  };

  const modalError =
    createMutation.error instanceof ApiClientError
      ? createMutation.error
      : updateMutation.error instanceof ApiClientError
        ? updateMutation.error
        : null;

  const onSubmit = (values: BankAccountFormValues) => {
    const { confirmAccountNumber: _confirm, ...input } = values;
    void _confirm;
    if (editingAccount) {
      updateMutation.mutate({ id: editingAccount.id, input }, { onSuccess: closeModal });
      return;
    }
    createMutation.mutate(input, { onSuccess: closeModal });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Landmark className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Company Bank Accounts</CardTitle>
              <CardDescription>
                Each bank account creates its own ledger in accounting and can be printed on GST
                invoices.
              </CardDescription>
            </div>
          </div>

          {canEdit ? (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add Bank Account
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <LoadingState label="Loading bank accounts..." className="border-0 py-8" />
        ) : error ? (
          <ErrorState
            message={
              error instanceof ApiClientError ? error.message : 'Unable to load bank accounts.'
            }
            correlationId={error instanceof ApiClientError ? error.correlationId : undefined}
            onRetry={() => void refetch()}
          />
        ) : !accounts || accounts.length === 0 ? (
          <EmptyState
            icon={<Landmark className="h-5 w-5" />}
            title="No bank accounts added yet"
            description="Add your company bank account for NEFT/RTGS/UPI receipts and invoice print details."
            action={
              canEdit ? (
                <Button size="sm" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  Add Bank Account
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {accounts.map((account) => (
              <div
                key={account.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{account.accountName}</span>
                    <span className="text-sm text-slate-500">· {account.bankName}</span>
                    {account.isDefault ? (
                      <Badge variant="default">
                        <Star className="h-3 w-3" />
                        Default
                      </Badge>
                    ) : null}
                    <StatusBadge status={account.syncStatus} />
                    {!account.isActive ? <StatusBadge status="INACTIVE" /> : null}
                  </div>
                  <p className="font-mono text-xs text-slate-600">
                    A/c: {maskAccountNumber(account.accountNumber)} · IFSC: {account.ifsc}
                    {account.branch ? ` · ${account.branch}` : ''}
                  </p>
                  {account.erpLedger ? (
                    <p className="text-xs text-slate-500">Ledger: {account.erpLedger}</p>
                  ) : null}
                  {account.syncStatus === 'FAILED' && account.syncError ? (
                    <p className="text-xs text-red-600">Sync error: {account.syncError}</p>
                  ) : null}
                </div>

                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {account.syncStatus === 'FAILED' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(account.id)}
                        disabled={retryMutation.isPending}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Sync
                      </Button>
                    ) : null}
                    {!account.isDefault && account.isActive ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateMutation.mutate({
                            id: account.id,
                            input: { isDefault: true },
                          })
                        }
                        disabled={updateMutation.isPending}
                      >
                        Set Default
                      </Button>
                    ) : null}
                    <Button variant="outline" size="sm" onClick={() => openEditModal(account)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Drawer
        open={modalOpen}
        onClose={closeModal}
        isDirty={isDirty}
        size="md"
        title={editingAccount ? 'Edit Bank Account' : 'Add Company Bank Account'}
        description={
          editingAccount
            ? 'Bank name, account name, and number lock automatically once used in a transaction.'
            : 'Creates a corresponding Bank Account ledger in accounting.'
        }
      >
        <DrawerForm
          onSubmit={handleSubmit(onSubmit)}
          body={
            <>
              {modalError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{modalError.message}</span>
                </div>
              ) : null}

              <FormField
                label="Bank Name"
                htmlFor="bankName"
                required
                error={errors.bankName?.message}
              >
                <Input id="bankName" placeholder="HDFC Bank" {...register('bankName')} />
              </FormField>

              <FormField
                label="Account / Ledger Name"
                htmlFor="accountName"
                required
                description="Name of the ledger created in accounting, e.g. HDFC Current A/c"
                error={errors.accountName?.message}
              >
                <Input
                  id="accountName"
                  placeholder="HDFC Current A/c"
                  {...register('accountName')}
                />
              </FormField>

              <FormField
                label="Account Number"
                htmlFor="accountNumber"
                required
                error={errors.accountNumber?.message}
              >
                <Input
                  id="accountNumber"
                  placeholder="50200012345678"
                  maxLength={18}
                  inputMode="numeric"
                  autoComplete="off"
                  className="font-mono"
                  onInput={allowDigitsOnly}
                  {...register('accountNumber')}
                />
              </FormField>

              <FormField
                label="Confirm Account Number"
                htmlFor="confirmAccountNumber"
                required
                description="Re-type to avoid a wrong number reaching payment advices"
                error={errors.confirmAccountNumber?.message}
              >
                <Input
                  id="confirmAccountNumber"
                  placeholder="Re-enter account number"
                  maxLength={18}
                  inputMode="numeric"
                  autoComplete="off"
                  className="font-mono"
                  onInput={allowDigitsOnly}
                  onPaste={(e) => e.preventDefault()}
                  {...register('confirmAccountNumber')}
                />
              </FormField>

              <FormField label="IFSC Code" htmlFor="ifsc" required error={errors.ifsc?.message}>
                <Input
                  id="ifsc"
                  placeholder="SBIN0001234"
                  maxLength={11}
                  className="font-mono uppercase"
                  onInput={allowAlphanumericUpperOnly}
                  {...register('ifsc')}
                />
              </FormField>

              <FormField label="Branch" htmlFor="branch" error={errors.branch?.message}>
                <Input
                  id="branch"
                  placeholder="Ring Road, Surat (optional)"
                  {...register('branch')}
                />
              </FormField>

              <label
                htmlFor="isDefault"
                className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 select-none"
              >
                <Checkbox id="isDefault" {...register('isDefault')} />
                <span>Set as default company bank account</span>
              </label>
            </>
          }
          footer={
            <FormActions
              onCancel={closeModal}
              submitLabel={editingAccount ? 'Save Changes' : 'Add Bank Account'}
              isSubmitting={createMutation.isPending || updateMutation.isPending}
            />
          }
        />
      </Drawer>
    </Card>
  );
}
