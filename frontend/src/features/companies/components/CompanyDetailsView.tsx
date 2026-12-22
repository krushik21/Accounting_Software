'use client';

import { plainSyncError } from '@/lib/sync-error';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  PlugZap,
  RefreshCw,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { DateDisplay } from '@/components/common/DateDisplay';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { allowDigitsOnly } from '@/lib/input-sanitizers';
import { panHolderType, stateNameFromCode } from '@/lib/validators/india';
import { ApiClientError } from '@/services/api/api-error';
import {
  useReplaceConnection,
  useRetryCompanySync,
  useTestConnection,
  useUpdateCompanyContact,
} from '../hooks/useCompany';
import {
  changeKeySchema,
  updateCompanyContactSchema,
  type ChangeKeyFormValues,
  type UpdateCompanyContactFormValues,
} from '../schemas/company.schema';
import type { ConnectionTestResult } from '../types/company.types';
import { ConnectionChecklist } from './ConnectionChecklist';
import type { Company } from '../types/company.types';
import { CompanyBankAccountsSection } from './CompanyBankAccountsSection';

export interface CompanyDetailsViewProps {
  company: Company;
  canEdit: boolean;
}

export function CompanyDetailsView({ company, canEdit }: CompanyDetailsViewProps) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);

  const updateMutation = useUpdateCompanyContact();
  const retryMutation = useRetryCompanySync();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<UpdateCompanyContactFormValues>({
    resolver: zodResolver(updateCompanyContactSchema),
    values: {
      addressLine1: company.addressLine1,
      addressLine2: company.addressLine2 ?? '',
      city: company.city,
      pincode: company.pincode,
      phone: company.phone ?? '',
      email: company.email ?? '',
    },
  });

  const apiError =
    updateMutation.error instanceof ApiClientError
      ? updateMutation.error
      : retryMutation.error instanceof ApiClientError
        ? retryMutation.error
        : null;

  const onSaveContact = (values: UpdateCompanyContactFormValues) => {
    updateMutation.mutate(values, {
      onSuccess: () => {
        setEditing(false);
      },
    });
  };

  const handleCancelEdit = () => {
    reset();
    setEditing(false);
  };

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden border-slate-200 transition-shadow hover:shadow-sm">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded((prev) => !prev);
            }
          }}
          className="flex cursor-pointer flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900">{company.name}</h2>
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-xs font-semibold text-blue-700">
                  {company.abbreviation}
                </span>
                <StatusBadge status={company.syncStatus} />
                {company.accountingReady ? (
                  <StatusBadge status="READY" label="Accounting Ready" />
                ) : null}
              </div>
              <p className="mt-1 text-sm text-slate-500">
                {company.legalName} · GSTIN:{' '}
                <span className="font-mono font-medium text-slate-700">{company.gstin}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            {company.syncStatus === 'FAILED' && canEdit ? (
              <Button
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  retryMutation.mutate();
                }}
                disabled={retryMutation.isPending}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${retryMutation.isPending ? 'animate-spin' : ''}`}
                />
                Retry Sync
              </Button>
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600">
              {expanded ? (
                <>
                  Hide Details <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  View Details <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </span>
          </div>
        </div>

        {company.syncStatus === 'FAILED' && company.syncError ? (
          <div className="border-t border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">
            <span className="font-semibold">Sync Error: </span>
            {plainSyncError(company.syncError)}
          </div>
        ) : null}
      </Card>

      <ErrorBanner error={apiError} />

      {expanded ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Legal &amp; Tax Profile</CardTitle>
                    <CardDescription>Locked after accounting engine initialization</CardDescription>
                  </div>
                  <Lock className="h-4 w-4 text-slate-400" />
                </div>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-slate-500">GSTIN</dt>
                    <dd className="mt-1 font-mono font-medium text-slate-900">{company.gstin}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">PAN</dt>
                    <dd className="mt-1 font-mono font-medium text-slate-900">
                      {company.pan}
                      {panHolderType(company.pan) ? (
                        <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">
                          ({panHolderType(company.pan)})
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">GST State Code</dt>
                    <dd className="mt-1 text-slate-900">
                      <span className="font-mono">{company.stateCode}</span>
                      {stateNameFromCode(company.stateCode)
                        ? ` – ${stateNameFromCode(company.stateCode)}`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Currency</dt>
                    <dd className="mt-1 text-slate-900">{company.currency}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Books Start Date</dt>
                    <dd className="mt-1">
                      <DateDisplay value={company.booksStartDate} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Last Updated</dt>
                    <dd className="mt-1">
                      <DateDisplay value={company.updatedAt} includeTime />
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-blue-600" />
                    <div>
                      <CardTitle>Address &amp; Contact</CardTitle>
                      <CardDescription>
                        Add or update registered address, phone, and email
                      </CardDescription>
                    </div>
                  </div>
                  {canEdit ? (
                    <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4 text-sm">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Registered Address</p>
                    <p className="mt-1 text-slate-900">{company.addressLine1}</p>
                    {company.addressLine2 ? (
                      <p className="text-slate-700">{company.addressLine2}</p>
                    ) : null}
                    <p className="text-slate-700">
                      {company.city} – <span className="font-mono">{company.pincode}</span>
                    </p>
                  </div>

                  <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="text-xs text-slate-500">Phone</p>
                        <p className="font-medium text-slate-900">
                          {company.phone || (
                            <span className="text-xs font-normal text-amber-600">
                              Not added yet
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="text-xs text-slate-500">Email</p>
                        <p className="font-medium text-slate-900">
                          {company.email || (
                            <span className="text-xs font-normal text-amber-600">
                              Not added yet
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <ConnectionCard company={company} canEdit={canEdit} />

          <CompanyBankAccountsSection canEdit={canEdit} />
        </div>
      ) : null}

      <Drawer
        open={editing}
        onClose={handleCancelEdit}
        isDirty={isDirty}
        size="md"
        title="Edit Address & Contact"
        description="Legal name, GSTIN and books start date are locked and cannot be changed here."
      >
        <DrawerForm
          onSubmit={handleSubmit(onSaveContact)}
          body={
            <>
              <ErrorBanner error={apiError} />
              <FormField
                label="Address Line 1"
                htmlFor="edit-addressLine1"
                required
                error={errors.addressLine1?.message}
              >
                <Input id="edit-addressLine1" {...register('addressLine1')} />
              </FormField>
              <FormField
                label="Address Line 2"
                htmlFor="edit-addressLine2"
                error={errors.addressLine2?.message}
              >
                <Input
                  id="edit-addressLine2"
                  placeholder="Optional"
                  {...register('addressLine2')}
                />
              </FormField>
              <FormField label="City" htmlFor="edit-city" required error={errors.city?.message}>
                <Input id="edit-city" {...register('city')} />
              </FormField>
              <FormField
                label="Pincode"
                htmlFor="edit-pincode"
                required
                error={errors.pincode?.message}
              >
                <Input
                  id="edit-pincode"
                  maxLength={6}
                  inputMode="numeric"
                  onInput={allowDigitsOnly}
                  {...register('pincode')}
                />
              </FormField>
              <FormField label="Phone" htmlFor="edit-phone" error={errors.phone?.message}>
                <Input id="edit-phone" placeholder="+91 98250 00000" {...register('phone')} />
              </FormField>
              <FormField label="Email" htmlFor="edit-email" error={errors.email?.message}>
                <Input id="edit-email" type="email" {...register('email')} />
              </FormField>
            </>
          }
          footer={
            <FormActions
              onCancel={handleCancelEdit}
              submitLabel="Save Contact"
              isSubmitting={updateMutation.isPending}
            />
          }
        />
      </Drawer>
    </div>
  );
}

/** Where this company's accounting lives, and a way to change the key (never the site). */
function ConnectionCard({ company, canEdit }: { company: Company; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  const testMutation = useTestConnection();
  const replaceMutation = useReplaceConnection();
  const { connection } = company;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangeKeyFormValues>({
    resolver: zodResolver(changeKeySchema),
    defaultValues: { apiKey: '', apiSecret: '' },
  });
  const apiError = replaceMutation.error instanceof ApiClientError ? replaceMutation.error : null;

  const close = () => {
    setOpen(false);
    setResult(null);
    reset();
    replaceMutation.reset();
  };

  const withSite = (v: ChangeKeyFormValues) => ({
    baseUrl: connection.baseUrl ?? '',
    siteName: connection.siteName ?? '',
    ...v,
  });

  const onSubmit = async (v: ChangeKeyFormValues) => {
    const tested = await testMutation.mutateAsync(withSite(v));
    setResult(tested);
    if (!tested.ok) return;
    replaceMutation.mutate(withSite(v), { onSuccess: close });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PlugZap className="h-4 w-4 text-blue-600" />
              <div>
                <CardTitle>Accounting Connection</CardTitle>
                <CardDescription>The ERPNext site this company keeps its books in</CardDescription>
              </div>
            </div>
            {canEdit && connection.own ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                Change Key
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {connection.own ? (
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">ERPNext Address</dt>
                <dd className="mt-1 break-all text-slate-900">{connection.baseUrl}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Site Name</dt>
                <dd className="mt-1 text-slate-900">{connection.siteName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">API Key</dt>
                <dd className="mt-1 font-mono text-slate-900">{connection.keyHint}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">
              This company uses the shared accounting site that was set up before every company got
              its own. Moving it to its own site is a separate step.
            </p>
          )}
        </CardContent>
      </Card>

      <Drawer
        open={open}
        onClose={close}
        isDirty={false}
        size="md"
        title="Change Key"
        description="Use a new key and secret for the same ERPNext site. The site itself cannot be changed."
      >
        <DrawerForm
          onSubmit={handleSubmit(onSubmit)}
          body={
            <>
              <ErrorBanner error={apiError} />
              <FormField label="ERPNext Address" htmlFor="chg-url">
                <Input
                  id="chg-url"
                  readOnly
                  value={connection.baseUrl ?? ''}
                  className="bg-slate-50"
                />
              </FormField>
              <FormField label="Site Name" htmlFor="chg-site">
                <Input
                  id="chg-site"
                  readOnly
                  value={connection.siteName ?? ''}
                  className="bg-slate-50"
                />
              </FormField>
              <FormField
                label="New API Key"
                htmlFor="chg-key"
                required
                error={errors.apiKey?.message}
              >
                <Input
                  id="chg-key"
                  autoComplete="off"
                  className="font-mono"
                  {...register('apiKey')}
                />
              </FormField>
              <FormField
                label="New API Secret"
                htmlFor="chg-secret"
                required
                error={errors.apiSecret?.message}
              >
                <Input
                  id="chg-secret"
                  type="password"
                  autoComplete="new-password"
                  className="font-mono"
                  {...register('apiSecret')}
                />
              </FormField>
              {result ? <ConnectionChecklist result={result} /> : null}
            </>
          }
          footer={
            <FormActions
              onCancel={close}
              submitLabel="Test & Save Key"
              isSubmitting={testMutation.isPending || replaceMutation.isPending}
            />
          }
        />
      </Drawer>
    </>
  );
}
