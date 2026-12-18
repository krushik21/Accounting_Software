'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Pencil, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { allowAlphanumericUpperOnly, allowDigitsOnly } from '@/lib/input-sanitizers';
import { GST_STATES, maskAccountNumber } from '@/lib/validators/india';
import { ApiClientError } from '@/services/api/api-error';
import { useParty, usePartyChildMutation, useRetryBankSync } from '../hooks/useParties';
import {
  addressFormSchema,
  bankFormSchema,
  contactFormSchema,
  type AddressFormValues,
  type BankFormValues,
  type ContactFormValues,
} from '../schemas/party.schema';
import type { PartyAddress, PartyBankAccount, PartyContact, PartyKind } from '../types/party.types';

function ErrorBanner({ error }: { error: ApiClientError | null }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>{error.message}</p>
        {error.details.map((d, i) => (
          <p key={i}>{d.issue}</p>
        ))}
      </div>
    </div>
  );
}

const asError = (e: unknown) => (e instanceof ApiClientError ? e : null);

// ---------------- Address ----------------

function AddressDrawer({
  kind,
  partyId,
  editing,
  onClose,
}: {
  kind: PartyKind;
  partyId: string;
  editing: PartyAddress | null;
  onClose: () => void;
}) {
  const mutation = usePartyChildMutation(kind, partyId, 'address');
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<AddressFormValues>({
    resolver: zodResolver(addressFormSchema),
    defaultValues: {
      addressType: editing?.addressType ?? 'SHIPPING',
      addressTitle: editing?.title ?? '',
      line1: editing?.line1 ?? '',
      line2: editing?.line2 ?? '',
      city: editing?.city ?? '',
      stateCode: editing?.stateCode ?? '',
      pincode: editing?.pincode ?? '',
      gstin: editing?.gstin ?? '',
      isPrimary: editing?.isPrimary ?? false,
    },
  });

  return (
    <Drawer
      open
      onClose={onClose}
      isDirty={isDirty}
      size="lg"
      title={editing ? 'Edit address' : 'Add address'}
      description="Goods are supplied to the shipping address; its state decides CGST+SGST or IGST on sales."
    >
      <DrawerForm
        onSubmit={handleSubmit((v) => {
          const gstin = v.gstin.trim().toUpperCase();
          const body = {
            addressType: v.addressType,
            ...(v.addressTitle ? { addressTitle: v.addressTitle } : {}),
            line1: v.line1,
            line2: editing ? v.line2 || null : v.line2 || undefined,
            city: v.city,
            stateCode: v.stateCode,
            pincode: v.pincode,
            gstin: editing ? gstin || null : gstin || undefined,
            isPrimary: v.isPrimary,
          };
          mutation.mutate({ childId: editing?.id, body }, { onSuccess: onClose });
        })}
        body={
          <>
            <ErrorBanner error={asError(mutation.error)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Type" htmlFor="adType" required>
                <Select id="adType" {...register('addressType')}>
                  <option value="BILLING">Billing</option>
                  <option value="SHIPPING">Shipping</option>
                </Select>
              </FormField>
              <FormField
                label="Title"
                htmlFor="adTitle"
                description="e.g. Head office, Godown"
                error={errors.addressTitle?.message}
              >
                <Input id="adTitle" {...register('addressTitle')} />
              </FormField>
            </div>
            <FormField
              label="Address Line 1"
              htmlFor="adLine1"
              required
              error={errors.line1?.message}
            >
              <Input id="adLine1" {...register('line1')} />
            </FormField>
            <FormField label="Address Line 2" htmlFor="adLine2" error={errors.line2?.message}>
              <Input id="adLine2" {...register('line2')} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="City" htmlFor="adCity" required error={errors.city?.message}>
                <Input id="adCity" {...register('city')} />
              </FormField>
              <FormField label="State" htmlFor="adState" required error={errors.stateCode?.message}>
                <Select id="adState" {...register('stateCode')}>
                  <option value="">Select state</option>
                  {Object.entries(GST_STATES).map(([code, name]) => (
                    <option key={code} value={code}>
                      {name} ({code})
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Pincode" htmlFor="adPin" required error={errors.pincode?.message}>
                <Input
                  id="adPin"
                  inputMode="numeric"
                  maxLength={6}
                  onInput={allowDigitsOnly}
                  {...register('pincode')}
                />
              </FormField>
            </div>
            <FormField
              label="GSTIN at this address"
              htmlFor="adGstin"
              description="Only if this address is a separate registration (same PAN)"
              error={errors.gstin?.message}
            >
              <Input
                id="adGstin"
                maxLength={15}
                className="font-mono uppercase"
                onInput={allowAlphanumericUpperOnly}
                {...register('gstin')}
              />
            </FormField>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <Checkbox {...register('isPrimary')} />
              Main address of its type
            </label>
          </>
        }
        footer={<FormActions onCancel={onClose} isSubmitting={mutation.isPending} />}
      />
    </Drawer>
  );
}

// ---------------- Contact ----------------

function ContactDrawer({
  kind,
  partyId,
  editing,
  onClose,
}: {
  kind: PartyKind;
  partyId: string;
  editing: PartyContact | null;
  onClose: () => void;
}) {
  const mutation = usePartyChildMutation(kind, partyId, 'contact');
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: {
      firstName: editing?.firstName ?? '',
      lastName: editing?.lastName ?? '',
      email: editing?.email ?? '',
      mobile: editing?.mobile ?? '',
      phone: editing?.phone ?? '',
      isPrimary: editing?.isPrimary ?? false,
    },
  });

  return (
    <Drawer
      open
      onClose={onClose}
      isDirty={isDirty}
      size="md"
      title={editing ? 'Edit contact' : 'Add contact'}
    >
      <DrawerForm
        onSubmit={handleSubmit((v) => {
          const opt = (x: string) => (editing ? x || null : x || undefined);
          mutation.mutate(
            {
              childId: editing?.id,
              body: {
                firstName: v.firstName,
                lastName: opt(v.lastName),
                email: opt(v.email),
                mobile: opt(v.mobile),
                phone: opt(v.phone),
                isPrimary: v.isPrimary,
              },
            },
            { onSuccess: onClose },
          );
        })}
        body={
          <>
            <ErrorBanner error={asError(mutation.error)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="First Name"
                htmlFor="ctFirst"
                required
                error={errors.firstName?.message}
              >
                <Input id="ctFirst" {...register('firstName')} />
              </FormField>
              <FormField label="Last Name" htmlFor="ctLast" error={errors.lastName?.message}>
                <Input id="ctLast" {...register('lastName')} />
              </FormField>
              <FormField label="Mobile" htmlFor="ctMobile" error={errors.mobile?.message}>
                <Input
                  id="ctMobile"
                  inputMode="tel"
                  placeholder="9876543210"
                  {...register('mobile')}
                />
              </FormField>
              <FormField label="Phone" htmlFor="ctPhone" error={errors.phone?.message}>
                <Input id="ctPhone" inputMode="tel" {...register('phone')} />
              </FormField>
            </div>
            <FormField label="Email" htmlFor="ctEmail" error={errors.email?.message}>
              <Input id="ctEmail" type="email" {...register('email')} />
            </FormField>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <Checkbox {...register('isPrimary')} />
              Main contact
            </label>
          </>
        }
        footer={<FormActions onCancel={onClose} isSubmitting={mutation.isPending} />}
      />
    </Drawer>
  );
}

// ---------------- Bank account ----------------

function BankDrawer({
  kind,
  partyId,
  editing,
  onClose,
}: {
  kind: PartyKind;
  partyId: string;
  editing: PartyBankAccount | null;
  onClose: () => void;
}) {
  const mutation = usePartyChildMutation(kind, partyId, 'bank');
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<BankFormValues>({
    resolver: zodResolver(bankFormSchema(Boolean(editing))),
    defaultValues: {
      bankName: editing?.bankName ?? '',
      accountHolderName: editing?.accountHolderName ?? '',
      accountNumber: '',
      confirmAccountNumber: '',
      ifsc: editing?.ifsc ?? '',
      branch: editing?.branch ?? '',
      isDefault: editing?.isDefault ?? false,
    },
  });

  return (
    <Drawer
      open
      onClose={onClose}
      isDirty={isDirty}
      size="lg"
      title={editing ? 'Edit bank account' : 'Add bank account'}
      description={
        kind === 'supplier'
          ? 'Used when paying this supplier.'
          : 'Used for refunds to this customer.'
      }
    >
      <DrawerForm
        onSubmit={handleSubmit((v) => {
          const body: Record<string, unknown> = {
            bankName: v.bankName,
            accountHolderName: v.accountHolderName,
            ifsc: v.ifsc.toUpperCase(),
            branch: editing ? v.branch || null : v.branch || undefined,
            isDefault: v.isDefault,
          };
          if (!editing || v.accountNumber) body.accountNumber = v.accountNumber;
          mutation.mutate({ childId: editing?.id, body }, { onSuccess: onClose });
        })}
        body={
          <>
            <ErrorBanner error={asError(mutation.error)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Bank Name"
                htmlFor="bkName"
                required
                error={errors.bankName?.message}
              >
                <Input id="bkName" {...register('bankName')} />
              </FormField>
              <FormField label="Branch" htmlFor="bkBranch" error={errors.branch?.message}>
                <Input id="bkBranch" {...register('branch')} />
              </FormField>
            </div>
            <FormField
              label="Account Holder Name"
              htmlFor="bkHolder"
              required
              error={errors.accountHolderName?.message}
            >
              <Input id="bkHolder" {...register('accountHolderName')} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Account Number"
                htmlFor="bkNo"
                required={!editing}
                description={
                  editing
                    ? `Saved: ${maskAccountNumber(editing.accountNumber)} — leave blank to keep`
                    : '9–18 digits'
                }
                error={errors.accountNumber?.message}
              >
                <Input
                  id="bkNo"
                  inputMode="numeric"
                  maxLength={18}
                  autoComplete="off"
                  onInput={allowDigitsOnly}
                  {...register('accountNumber')}
                />
              </FormField>
              <FormField
                label="Confirm Account Number"
                htmlFor="bkNo2"
                required={!editing}
                error={errors.confirmAccountNumber?.message}
              >
                <Input
                  id="bkNo2"
                  inputMode="numeric"
                  maxLength={18}
                  autoComplete="off"
                  onInput={allowDigitsOnly}
                  onPaste={(e) => e.preventDefault()}
                  {...register('confirmAccountNumber')}
                />
              </FormField>
            </div>
            <FormField label="IFSC" htmlFor="bkIfsc" required error={errors.ifsc?.message}>
              <Input
                id="bkIfsc"
                maxLength={11}
                placeholder="HDFC0001234"
                className="font-mono uppercase"
                onInput={allowAlphanumericUpperOnly}
                {...register('ifsc')}
              />
            </FormField>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <Checkbox {...register('isDefault')} />
              Default account
            </label>
          </>
        }
        footer={<FormActions onCancel={onClose} isSubmitting={mutation.isPending} />}
      />
    </Drawer>
  );
}

// ---------------- The details drawer ----------------

type Child =
  | { type: 'address'; row: PartyAddress | null }
  | { type: 'contact'; row: PartyContact | null }
  | { type: 'bank'; row: PartyBankAccount | null };

function SectionHeader({
  title,
  canEdit,
  onAdd,
}: {
  title: string;
  canEdit: boolean;
  onAdd: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {canEdit ? (
        <Button type="button" size="sm" variant="outline" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      ) : null}
    </div>
  );
}

function Row({
  children,
  inactive,
  actions,
}: {
  children: React.ReactNode;
  inactive?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <li
      className={`flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm ${
        inactive ? 'bg-slate-50 text-slate-400' : 'text-slate-700'
      }`}
    >
      <div className="min-w-0">{children}</div>
      <div className="flex shrink-0 gap-1.5">{actions}</div>
    </li>
  );
}

export function PartyDetailsDrawer({
  kind,
  partyId,
  canEdit,
  onClose,
}: {
  kind: PartyKind;
  partyId: string;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { data: party, isLoading } = useParty(kind, partyId);
  const [child, setChild] = useState<Child | null>(null);
  const addressM = usePartyChildMutation(kind, partyId, 'address');
  const contactM = usePartyChildMutation(kind, partyId, 'contact');
  const bankM = usePartyChildMutation(kind, partyId, 'bank');
  const retryBank = useRetryBankSync(kind, partyId);
  const toggleError = asError(addressM.error ?? contactM.error ?? bankM.error);

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        size="lg"
        title={party ? party.name : 'Details'}
        description={party ? `${party.code} · addresses, contacts and bank accounts` : undefined}
      >
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {isLoading || !party ? <p className="text-sm text-slate-500">Loading…</p> : null}
          <ErrorBanner error={toggleError} />
          {party ? (
            <>
              <section className="space-y-2">
                <SectionHeader
                  title="Addresses"
                  canEdit={canEdit}
                  onAdd={() => setChild({ type: 'address', row: null })}
                />
                <ul className="space-y-2">
                  {party.addresses.map((a) => (
                    <Row
                      key={a.id}
                      inactive={!a.isActive}
                      actions={
                        canEdit ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setChild({ type: 'address', row: a })}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={addressM.isPending || (a.isPrimary && a.isActive)}
                              title={
                                a.isPrimary && a.isActive
                                  ? 'Make another address main first'
                                  : undefined
                              }
                              onClick={() =>
                                addressM.mutate({ childId: a.id, body: { isActive: !a.isActive } })
                              }
                            >
                              {a.isActive ? 'Disable' : 'Enable'}
                            </Button>
                          </>
                        ) : null
                      }
                    >
                      <p className="font-medium">
                        {a.title}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          · {a.addressType === 'BILLING' ? 'Billing' : 'Shipping'}
                        </span>
                        {a.isPrimary ? (
                          <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            MAIN
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs">
                        {a.line1}
                        {a.line2 ? `, ${a.line2}` : ''}, {a.city} – {a.pincode},{' '}
                        {GST_STATES[a.stateCode] ?? a.stateCode}
                      </p>
                      {a.gstin ? (
                        <p className="font-mono text-[11px] text-slate-500">{a.gstin}</p>
                      ) : null}
                    </Row>
                  ))}
                </ul>
              </section>

              <section className="space-y-2">
                <SectionHeader
                  title="Contacts"
                  canEdit={canEdit}
                  onAdd={() => setChild({ type: 'contact', row: null })}
                />
                {party.contacts.length === 0 ? (
                  <p className="text-xs text-slate-500">No contacts yet.</p>
                ) : null}
                <ul className="space-y-2">
                  {party.contacts.map((c) => (
                    <Row
                      key={c.id}
                      inactive={!c.isActive}
                      actions={
                        canEdit ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setChild({ type: 'contact', row: c })}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={contactM.isPending}
                              onClick={() =>
                                contactM.mutate({ childId: c.id, body: { isActive: !c.isActive } })
                              }
                            >
                              {c.isActive ? 'Disable' : 'Enable'}
                            </Button>
                          </>
                        ) : null
                      }
                    >
                      <p className="font-medium">
                        {c.firstName} {c.lastName ?? ''}
                        {c.isPrimary ? (
                          <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            MAIN
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs">
                        {[c.mobile, c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </Row>
                  ))}
                </ul>
              </section>

              <section className="space-y-2">
                <SectionHeader
                  title="Bank accounts"
                  canEdit={canEdit}
                  onAdd={() => setChild({ type: 'bank', row: null })}
                />
                {party.bankAccounts.length === 0 ? (
                  <p className="text-xs text-slate-500">No bank accounts yet.</p>
                ) : null}
                <ul className="space-y-2">
                  {party.bankAccounts.map((b) => (
                    <Row
                      key={b.id}
                      inactive={!b.isActive}
                      actions={
                        canEdit ? (
                          <>
                            {b.syncStatus === 'FAILED' || b.syncStatus === 'RETRY_REQUIRED' ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => retryBank.mutate(b.id)}
                                disabled={retryBank.isPending}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setChild({ type: 'bank', row: b })}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={bankM.isPending || (b.isDefault && b.isActive)}
                              title={
                                b.isDefault && b.isActive
                                  ? 'Make another account default first'
                                  : undefined
                              }
                              onClick={() =>
                                bankM.mutate({ childId: b.id, body: { isActive: !b.isActive } })
                              }
                            >
                              {b.isActive ? 'Disable' : 'Enable'}
                            </Button>
                          </>
                        ) : null
                      }
                    >
                      <p className="font-medium">
                        {b.bankName}
                        {b.isDefault ? (
                          <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            DEFAULT
                          </span>
                        ) : null}{' '}
                        <StatusBadge status={b.syncStatus} />
                      </p>
                      <p className="font-mono text-xs">
                        {maskAccountNumber(b.accountNumber)} · {b.ifsc}
                      </p>
                      <p className="text-xs">
                        {b.accountHolderName}
                        {b.branch ? ` · ${b.branch}` : ''}
                      </p>
                    </Row>
                  ))}
                </ul>
              </section>
            </>
          ) : null}
        </div>
      </Drawer>

      {child?.type === 'address' ? (
        <AddressDrawer
          kind={kind}
          partyId={partyId}
          editing={child.row}
          onClose={() => setChild(null)}
        />
      ) : null}
      {child?.type === 'contact' ? (
        <ContactDrawer
          kind={kind}
          partyId={partyId}
          editing={child.row}
          onClose={() => setChild(null)}
        />
      ) : null}
      {child?.type === 'bank' ? (
        <BankDrawer
          kind={kind}
          partyId={partyId}
          editing={child.row}
          onClose={() => setChild(null)}
        />
      ) : null}
    </>
  );
}
