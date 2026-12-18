'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormActions } from '@/components/forms/FormActions';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormField } from '@/components/forms/FormField';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { allowAlphanumericUpperOnly, allowDigitsOnly } from '@/lib/input-sanitizers';
import { GST_STATES, maskAccountNumber } from '@/lib/validators/india';
import { ApiClientError } from '@/services/api/api-error';
import { usePartyChildMutation } from '../hooks/useParties';
import {
  addressFormSchema,
  bankFormSchema,
  contactFormSchema,
  type AddressFormValues,
  type BankFormValues,
  type ContactFormValues,
} from '../schemas/party.schema';
import type { PartyAddress, PartyBankAccount, PartyContact, PartyKind } from '../types/party.types';

export const asError = (e: unknown) => (e instanceof ApiClientError ? e : null);

// ---------------- Address ----------------

export function AddressDrawer({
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

export function ContactDrawer({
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

export function BankDrawer({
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
