'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { FormActions } from '@/components/forms/FormActions';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { LockedField } from '@/components/forms/LockedField';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  useMasterList,
  useMasterSettings,
  usePaymentTerms,
} from '@/features/masters/hooks/useMasters';
import {
  applyServerFieldErrors,
  messagesOf,
  onInvalidSubmit,
  scrollToFirstProblem,
} from '@/lib/form-errors';
import { parseMoney } from '@/lib/money';
import { allowAlphanumericUpperOnly, allowDigitsOnly } from '@/lib/input-sanitizers';
import { GST_STATES, gstinProblem, panFromGstin } from '@/lib/validators/india';
import { ApiClientError } from '@/services/api/api-error';
import { useCreateParty, useTdsSections, useTdsSetup, useUpdateParty } from '../hooks/useParties';
import {
  GST_CATEGORY_OPTIONS,
  GSTIN_REQUIRED,
  MSME_OPTIONS,
  PARTY_TYPE_OPTIONS,
  effectivePan,
  panHolderHint,
  partyFormSchema,
  type PartyFormValues,
} from '../schemas/party.schema';
import type { GstCategory, Party, PartyKind } from '../types/party.types';

const LABEL: Record<PartyKind, string> = { customer: 'Customer', supplier: 'Supplier' };

/** Plain-language tax consequence of the GST category, shown under the field. */
function categoryNote(kind: PartyKind, c: GstCategory): string | null {
  if (kind === 'supplier') {
    if (c === 'UNREGISTERED')
      return 'Bills from an unregistered supplier carry no GST and give no input tax credit. Use reverse charge only where the law requires it (e.g. transport/GTA services).';
    if (c === 'REGISTERED_COMPOSITION')
      return 'A composition supplier issues a bill of supply: no GST on the bill, no input tax credit.';
    if (c === 'SEZ') return 'Purchases from an SEZ unit are charged IGST.';
    if (c === 'OVERSEAS')
      return 'Imports are not supported yet: purchase bills cannot be raised against an overseas supplier.';
    return null;
  }
  if (c === 'SEZ') return 'Sales to an SEZ unit are charged IGST.';
  if (c === 'OVERSEAS')
    return 'Exports are zero-rated and need the company LUT number (Default Masters). No GST is charged.';
  if (c === 'UNREGISTERED')
    return 'Invoices to unregistered buyers are B2C: no buyer GSTIN is printed.';
  return null;
}

function blank(): PartyFormValues {
  return {
    name: '',
    partyType: 'COMPANY',
    groupId: '',
    territoryId: '',
    gstCategory: 'REGISTERED_REGULAR',
    gstin: '',
    pan: '',
    paymentTermsId: '',
    creditLimit: '',
    notes: '',
    tdsCategoryId: '',
    reverseCharge: false,
    msmeType: 'NONE',
    udyamNo: '',
    billLine1: '',
    billLine2: '',
    billCity: '',
    billState: '',
    billPincode: '',
    contactFirstName: '',
    contactLastName: '',
    contactMobile: '',
    contactEmail: '',
  };
}

function fromParty(kind: PartyKind, p: Party): PartyFormValues {
  return {
    ...blank(),
    name: p.name,
    partyType: (kind === 'customer' ? p.customerType : p.supplierType) ?? 'COMPANY',
    groupId: (kind === 'customer' ? p.customerGroup?.id : p.supplierGroup?.id) ?? '',
    territoryId: p.territory?.id ?? '',
    gstCategory: p.gstCategory,
    gstin: p.gstin ?? '',
    pan: p.pan ?? '',
    paymentTermsId: p.paymentTerms?.id ?? '',
    creditLimit: p.creditLimit != null ? String(p.creditLimit) : '',
    notes: p.notes ?? '',
    tdsCategoryId: p.tdsCategory?.id ?? '',
    reverseCharge: p.reverseCharge ?? false,
    msmeType: p.msmeType ?? 'NONE',
    udyamNo: p.udyamNo ?? '',
  };
}

/** Backend field names that map onto a form field, so a server complaint shows under the right input. */
const SERVER_FIELD: Record<string, FieldPath<PartyFormValues>> = {
  name: 'name',
  gstin: 'gstin',
  pan: 'pan',
  gstCategory: 'gstCategory',
  udyamNo: 'udyamNo',
  tdsCategoryId: 'tdsCategoryId',
  paymentTermsId: 'paymentTermsId',
  supplierGroupId: 'groupId',
  customerGroupId: 'groupId',
  territoryId: 'territoryId',
  creditLimit: 'creditLimit',
};

export function PartyFormDrawer({
  kind,
  open,
  editing,
  onClose,
}: {
  kind: PartyKind;
  open: boolean;
  editing: Party | null;
  onClose: () => void;
}) {
  // The drawer is re-mounted per open (see key in the caller) so default values are always fresh.
  const isEdit = Boolean(editing);
  const locked = Boolean(editing?.isUsed);
  const schema = useMemo(() => partyFormSchema(kind, !isEdit), [kind, isEdit]);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isDirty, isSubmitted },
  } = useForm<PartyFormValues>({
    resolver: zodResolver(schema),
    defaultValues: editing ? fromParty(kind, editing) : blank(),
  });

  const create = useCreateParty(kind);
  const update = useUpdateParty(kind);
  const [serverError, setServerError] = useState<ApiClientError | null>(null);

  const { data: settings } = useMasterSettings();
  // A new customer needs a group and a territory: if the company has no default for one, the user must pick it.
  const defaultGroupId = kind === 'customer' ? settings?.defaultCustomerGroupId : null;
  const noDefaultGroup = kind === 'customer' && !editing && Boolean(settings) && !defaultGroupId;
  const noDefaultTerritory =
    kind === 'customer' && !editing && Boolean(settings) && !settings?.defaultTerritoryId;
  const { data: groups } = useMasterList(kind === 'customer' ? 'CUSTOMER_GROUP' : 'SUPPLIER_GROUP');
  const { data: territories } = useMasterList('TERRITORY');
  const { data: terms } = usePaymentTerms();
  const { data: tds } = useTdsSections(kind === 'supplier');
  const tdsSetup = useTdsSetup();
  const [ledger, setLedger] = useState('');

  const activeGroups = (groups ?? []).filter((g) => g.isActive || g.id === watch('groupId'));
  const activeTerritories = (territories ?? []).filter(
    (t) => t.isActive || t.id === watch('territoryId'),
  );
  const activeTerms = (terms ?? []).filter((t) => t.isActive || t.id === watch('paymentTermsId'));
  const sections = (tds?.sections ?? []).filter(
    (s) => s.isActive || s.id === watch('tdsCategoryId'),
  );

  const category = watch('gstCategory');
  const gstinRaw = watch('gstin').trim().toUpperCase();
  const panRaw = watch('pan').trim().toUpperCase();
  const gstinValid = gstinRaw.length === 15 && !gstinProblem(gstinRaw);
  const pan = effectivePan(gstinValid ? gstinRaw : '', panRaw);
  const msme = watch('msmeType');
  const needsGstin = GSTIN_REQUIRED.includes(category);
  const tdsId = watch('tdsCategoryId');
  const note = categoryNote(kind, category);

  const pending = create.isPending || update.isPending;

  const onGstinInput = (e: React.FormEvent<HTMLInputElement>) => {
    allowAlphanumericUpperOnly(e);
    const v = e.currentTarget.value;
    if (v.length === 15 && !gstinProblem(v)) {
      // A valid GSTIN fixes the PAN and, for a new party, suggests the billing state.
      setValue('pan', panFromGstin(v), { shouldDirty: true, shouldValidate: true });
      if (!isEdit && !watch('billState'))
        setValue('billState', v.slice(0, 2), { shouldDirty: true });
    }
  };

  const onSubmit = handleSubmit((v) => {
    setServerError(null);
    let missing = false;
    if (noDefaultGroup && !v.groupId) {
      setError('groupId', {
        message:
          'Select a customer group (no company default is set; you can set one in Default Masters)',
      });
      missing = true;
    }
    if (noDefaultTerritory && !v.territoryId) {
      setError('territoryId', {
        message:
          'Select a territory (no company default is set; you can set one in Default Masters)',
      });
      missing = true;
    }
    if (missing) {
      scrollToFirstProblem();
      return;
    }
    const gstin = needsGstin ? v.gstin.trim().toUpperCase() : '';
    const str = (x: string) => (x.trim() ? x.trim() : null);
    const body: Record<string, unknown> = {
      name: v.name,
      [kind === 'customer' ? 'customerType' : 'supplierType']: v.partyType,
      [kind === 'customer' ? 'customerGroupId' : 'supplierGroupId']: v.groupId || undefined,
      gstCategory: v.gstCategory,
      gstin: gstin || null,
      pan: gstin ? null : str(v.pan.toUpperCase()),
      paymentTermsId: v.paymentTermsId || null,
      notes: str(v.notes),
    };
    if (kind === 'customer') {
      body.territoryId = v.territoryId || undefined;
      body.creditLimit = parseMoney(v.creditLimit);
    } else {
      body.tdsCategoryId = v.tdsCategoryId || null;
      body.reverseCharge = v.reverseCharge;
      body.msmeType = v.msmeType;
      body.udyamNo = v.msmeType === 'NONE' ? null : str(v.udyamNo.toUpperCase());
    }

    const fail = (err: unknown) => {
      if (!(err instanceof ApiClientError)) return;
      setServerError(err);
      applyServerFieldErrors(err, setError, SERVER_FIELD);
    };

    if (editing) {
      update.mutate({ id: editing.id, body }, { onSuccess: onClose, onError: fail });
      return;
    }
    body.addresses = [
      {
        addressType: 'BILLING',
        line1: v.billLine1,
        line2: v.billLine2 || undefined,
        city: v.billCity,
        stateCode: v.billState,
        pincode: v.billPincode,
        gstin: gstin || undefined,
        isPrimary: true,
      },
    ];
    if (v.contactFirstName) {
      body.contacts = [
        {
          firstName: v.contactFirstName,
          lastName: v.contactLastName || undefined,
          mobile: v.contactMobile || undefined,
          email: v.contactEmail || undefined,
          isPrimary: true,
        },
      ];
    }
    create.mutate(body, { onSuccess: onClose, onError: fail });
  }, onInvalidSubmit);

  const lockedRow = (label: string, value: string) => <LockedField label={label} value={value} />;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      isDirty={isDirty}
      size="xl"
      title={editing ? `Edit ${editing.name}` : `New ${LABEL[kind]}`}
      description={
        editing
          ? `${editing.code}${locked ? ' · type, GST category, GSTIN and PAN are locked because it is used' : ''}`
          : 'The main billing address is needed; add more addresses, contacts and bank accounts after saving.'
      }
    >
      <DrawerForm
        onSubmit={onSubmit}
        body={
          <>
            <ErrorBanner error={serverError} inlineFields={Object.keys(SERVER_FIELD)} />

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Basic details</h3>
              <FormField label="Name" htmlFor="name" required error={errors.name?.message}>
                <Input
                  id="name"
                  autoFocus
                  placeholder="Registered / trade name"
                  {...register('name')}
                />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-3">
                {locked ? (
                  lockedRow(
                    'Type',
                    PARTY_TYPE_OPTIONS.find((o) => o.value === watch('partyType'))?.label ?? '',
                  )
                ) : (
                  <FormField label="Type" htmlFor="partyType" required>
                    <Select id="partyType" {...register('partyType')}>
                      {PARTY_TYPE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                )}
                <FormField
                  label={`${LABEL[kind]} Group`}
                  htmlFor="groupId"
                  required={kind === 'supplier' || noDefaultGroup}
                  description={
                    kind === 'customer' && !noDefaultGroup ? 'Blank = company default' : undefined
                  }
                  error={errors.groupId?.message}
                >
                  <Select id="groupId" {...register('groupId')}>
                    <option value="">
                      {kind === 'customer' && !noDefaultGroup ? 'Default group' : 'Select group'}
                    </option>
                    {activeGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                {kind === 'customer' ? (
                  <FormField
                    label="Territory"
                    htmlFor="territoryId"
                    required={noDefaultTerritory}
                    description={noDefaultTerritory ? undefined : 'Blank = company default'}
                    error={errors.territoryId?.message}
                  >
                    <Select id="territoryId" {...register('territoryId')}>
                      <option value="">
                        {noDefaultTerritory ? 'Select territory' : 'Default territory'}
                      </option>
                      {activeTerritories.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                ) : null}
              </div>
            </section>

            <section className="space-y-3 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-semibold text-slate-800">GST and PAN</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {locked ? (
                  lockedRow(
                    'GST Category',
                    GST_CATEGORY_OPTIONS.find((o) => o.value === category)?.label ?? category,
                  )
                ) : (
                  <FormField
                    label="GST Category"
                    htmlFor="gstCategory"
                    required
                    error={errors.gstCategory?.message}
                  >
                    <Select
                      id="gstCategory"
                      {...register('gstCategory', {
                        onChange: (e) => {
                          // Categories without a GSTIN clear it so a stale value cannot be submitted.
                          if (!GSTIN_REQUIRED.includes(e.target.value)) setValue('gstin', '');
                        },
                      })}
                    >
                      {GST_CATEGORY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                )}
                {locked ? (
                  lockedRow('GSTIN', watch('gstin') || '—')
                ) : (
                  <FormField
                    label="GSTIN"
                    htmlFor="gstin"
                    required={needsGstin}
                    description={
                      needsGstin ? 'Checked with the GSTIN check digit' : 'Not applicable'
                    }
                    error={errors.gstin?.message}
                  >
                    <Input
                      id="gstin"
                      maxLength={15}
                      readOnly={!needsGstin}
                      placeholder="24ABCPE1234F1Z5"
                      className="font-mono uppercase"
                      {...register('gstin', { onChange: (e) => onGstinInput(e) })}
                    />
                  </FormField>
                )}
                {locked ? (
                  lockedRow('PAN', watch('pan') || '—')
                ) : (
                  <FormField
                    label="PAN"
                    htmlFor="pan"
                    description={
                      gstinValid
                        ? `From GSTIN${panHolderHint(pan) ? ` · ${panHolderHint(pan)}` : ''}`
                        : (panHolderHint(panRaw) ?? 'Needed for TDS')
                    }
                    error={errors.pan?.message}
                  >
                    <Input
                      id="pan"
                      maxLength={10}
                      readOnly={gstinValid}
                      placeholder="ABCPE1234F"
                      className="font-mono uppercase"
                      onInput={allowAlphanumericUpperOnly}
                      {...register('pan')}
                    />
                  </FormField>
                )}
              </div>
              {note ? (
                <p className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {note}
                </p>
              ) : null}
            </section>

            {kind === 'supplier' ? (
              <section className="space-y-3 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold text-slate-800">
                  TDS, reverse charge and MSME
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    label="TDS Section"
                    htmlFor="tdsCategoryId"
                    description="Deducted by default on this supplier's bills; can be switched off on a bill"
                    error={errors.tdsCategoryId?.message}
                  >
                    <Select id="tdsCategoryId" {...register('tdsCategoryId')}>
                      <option value="">No TDS</option>
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.rates[0] ? ` – ${s.rates[0].rate}%` : ''}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <label className="flex cursor-pointer items-start gap-2 pt-6 text-sm text-slate-700">
                    <Checkbox className="mt-0.5" {...register('reverseCharge')} />
                    <span>
                      Reverse charge
                      <span className="block text-xs text-slate-500">
                        We pay the GST ourselves on this supplier&apos;s bills (notified services
                        such as GTA freight, s.9(3)).
                      </span>
                    </span>
                  </label>
                </div>
                {tdsId && !pan ? (
                  <p className="text-xs font-medium text-red-600">
                    A TDS section needs the supplier&apos;s PAN.
                  </p>
                ) : null}
                {tds && sections.length === 0 ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    No TDS sections imported yet.
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={tdsSetup.importSections.isPending}
                      onClick={() => tdsSetup.importSections.mutate()}
                    >
                      Import from accounting
                    </Button>
                  </div>
                ) : null}
                {tds && !tds.tdsPayableLedger ? (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <label className="flex flex-col gap-1">
                      TDS Payable ledger (needed before a section can be used)
                      <Input
                        value={ledger}
                        onChange={(e) => setLedger(e.target.value)}
                        placeholder="TDS Payable - ABC"
                        className="w-64 bg-white"
                      />
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={ledger.trim().length < 2 || tdsSetup.saveLedger.isPending}
                      onClick={() => tdsSetup.saveLedger.mutate(ledger.trim())}
                    >
                      Save ledger
                    </Button>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="MSME Type" htmlFor="msmeType">
                    <Select id="msmeType" {...register('msmeType')}>
                      {MSME_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField
                    label="Udyam Number"
                    htmlFor="udyamNo"
                    required={msme !== 'NONE'}
                    error={errors.udyamNo?.message}
                  >
                    <Input
                      id="udyamNo"
                      readOnly={msme === 'NONE'}
                      placeholder="UDYAM-GJ-22-0012345"
                      className="font-mono uppercase"
                      {...register('udyamNo')}
                    />
                  </FormField>
                </div>
                {msme === 'MICRO' || msme === 'SMALL' ? (
                  <p className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Section 43B(h): pay a Micro or Small supplier within 45 days (15 days with no
                    written agreement) or the expense is allowed only when paid. Keep payment terms
                    at 45 days or less.
                  </p>
                ) : null}
                {msme === 'MEDIUM' ? (
                  <p className="text-xs text-slate-500">
                    Medium enterprises are not covered by section 43B(h).
                  </p>
                ) : null}
              </section>
            ) : null}

            <section className="space-y-3 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-semibold text-slate-800">Terms</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  label="Payment Terms"
                  htmlFor="paymentTermsId"
                  description="Blank = company default"
                  error={errors.paymentTermsId?.message}
                >
                  <Select id="paymentTermsId" {...register('paymentTermsId')}>
                    <option value="">Company default</option>
                    {activeTerms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.creditDays} days)
                      </option>
                    ))}
                  </Select>
                </FormField>
                {kind === 'customer' ? (
                  <FormField
                    label="Credit Limit (₹)"
                    htmlFor="creditLimit"
                    description="Blank = no limit"
                    error={errors.creditLimit?.message}
                  >
                    <Input
                      id="creditLimit"
                      inputMode="decimal"
                      placeholder="0.00"
                      {...register('creditLimit')}
                    />
                  </FormField>
                ) : null}
              </div>
            </section>

            {!isEdit ? (
              <>
                <section className="space-y-3 border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-800">Main billing address</h3>
                  <FormField
                    label="Address Line 1"
                    htmlFor="billLine1"
                    required
                    error={errors.billLine1?.message}
                  >
                    <Input id="billLine1" {...register('billLine1')} />
                  </FormField>
                  <FormField
                    label="Address Line 2"
                    htmlFor="billLine2"
                    error={errors.billLine2?.message}
                  >
                    <Input id="billLine2" {...register('billLine2')} />
                  </FormField>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <FormField
                      label="City"
                      htmlFor="billCity"
                      required
                      error={errors.billCity?.message}
                    >
                      <Input id="billCity" {...register('billCity')} />
                    </FormField>
                    <FormField
                      label="State"
                      htmlFor="billState"
                      required
                      error={errors.billState?.message}
                    >
                      <Select id="billState" {...register('billState')}>
                        <option value="">Select state</option>
                        {Object.entries(GST_STATES).map(([code, name]) => (
                          <option key={code} value={code}>
                            {name} ({code})
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField
                      label="Pincode"
                      htmlFor="billPincode"
                      required
                      error={errors.billPincode?.message}
                    >
                      <Input
                        id="billPincode"
                        inputMode="numeric"
                        maxLength={6}
                        onInput={allowDigitsOnly}
                        {...register('billPincode')}
                      />
                    </FormField>
                  </div>
                </section>

                <section className="space-y-3 border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-800">Main contact (optional)</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField
                      label="First Name"
                      htmlFor="contactFirstName"
                      error={errors.contactFirstName?.message}
                    >
                      <Input id="contactFirstName" {...register('contactFirstName')} />
                    </FormField>
                    <FormField label="Last Name" htmlFor="contactLastName">
                      <Input id="contactLastName" {...register('contactLastName')} />
                    </FormField>
                    <FormField
                      label="Mobile"
                      htmlFor="contactMobile"
                      error={errors.contactMobile?.message}
                    >
                      <Input
                        id="contactMobile"
                        inputMode="tel"
                        placeholder="9876543210"
                        {...register('contactMobile')}
                      />
                    </FormField>
                    <FormField
                      label="Email"
                      htmlFor="contactEmail"
                      error={errors.contactEmail?.message}
                    >
                      <Input id="contactEmail" type="email" {...register('contactEmail')} />
                    </FormField>
                  </div>
                </section>
              </>
            ) : null}

            <FormField label="Notes" htmlFor="notes" error={errors.notes?.message}>
              <Textarea id="notes" {...register('notes')} />
            </FormField>
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            isSubmitting={pending}
            submitLabel={editing ? 'Save Changes' : `Create ${LABEL[kind]}`}
            problems={isSubmitted ? messagesOf(errors) : []}
          />
        }
      />
    </Drawer>
  );
}
