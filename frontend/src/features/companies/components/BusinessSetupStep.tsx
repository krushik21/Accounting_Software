'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { APP_ROUTES } from '@/constants/routes';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { mastersApi } from '@/features/masters/services/masters-api';
import type { MasterListEntry } from '@/features/masters/types/masters.types';
import { allowAlphanumericUpperOnly, allowDigitsOnly } from '@/lib/input-sanitizers';
import { plainSyncError } from '@/lib/sync-error';
import { toast } from '@/lib/toast';
import { ApiClientError } from '@/services/api/api-error';
import {
  businessSetupSchema,
  hasBankDetails,
  ledgerNameFor,
  type BusinessSetupFormValues,
} from '../schemas/company.schema';
import { COMPANY_BANKS_QUERY_KEY } from '../hooks/useCompany';
import { companyApi } from '../services/company-api';
import type { Company } from '../types/company.types';

/** ERPNext's own top-level groups: they hold the others and are not chosen for a customer. */
const GROUP_ROOT = 'All Customer Groups';
const TERRITORY_ROOT = 'All Territories';

/** The names most businesses want, tried in this order before falling back to the first one. */
const USUAL_GROUPS = ['Commercial', 'Individual'];
const USUAL_TERRITORIES = ['India', 'Rest Of The World'];

/** How long to wait for the bank account to reach ERPNext: 30 looks, 1.5 seconds apart. */
const BANK_LOOKS = 30;
const BANK_LOOK_EVERY_MS = 1500;

/** A problem we can explain in plain words; shown to the person as it is. */
class StepProblem extends Error {}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const choices = (entries: MasterListEntry[] | undefined, root: string) =>
  (entries ?? []).filter((e) => e.isActive && e.name !== root);

function preselected(entries: MasterListEntry[], usual: string[]): string {
  for (const name of usual) {
    const hit = entries.find((e) => e.name === name);
    if (hit) return hit.id;
  }
  return entries[0]?.id ?? '';
}

/** Waits until the bank account is in ERPNext: payment modes can only be linked to a synced one. */
async function waitForBank(id: string): Promise<void> {
  for (let look = 0; look < BANK_LOOKS; look += 1) {
    const row = (await companyApi.listBankAccounts()).find((b) => b.id === id);
    if (row?.syncStatus === 'SUCCESS') return;
    if (row?.syncStatus === 'FAILED') {
      const why = plainSyncError(row.syncError);
      throw new StepProblem(
        `The bank account is saved, but ERPNext did not accept it${why ? `. ${why}` : '.'} Fix it under Company, then set the sales defaults under Default Masters.`,
      );
    }
    await sleep(BANK_LOOK_EVERY_MS);
  }
  throw new StepProblem(
    'The bank account is still on its way to ERPNext. Wait a minute and press Try again, or skip and set the sales defaults later under Default Masters.',
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-slate-200 pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
      </div>
      {children}
    </section>
  );
}

/**
 * After the books are ready: the few things a business usually sets first. None of it is needed to
 * start, so every part can be left empty and "Skip for now" goes straight to the dashboard; the same
 * things are still on Company and Default Masters. What is typed is saved in this order: bank
 * account, payment terms, then the sales defaults (once the bank account is in ERPNext, so the
 * payment modes can be linked to it).
 */
export function BusinessSetupStep({ company }: { company: Company }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const goOn = () => router.push(APP_ROUTES.DASHBOARD);

  // ERPNext's standard groups and territories are copied in once when this step opens, so there is
  // something to choose from.
  const standardLists = useQuery({
    queryKey: ['company-setup', company.id, 'standard-lists'],
    queryFn: async () => {
      const result = await mastersApi.importDefaultLists();
      await queryClient.invalidateQueries({ queryKey: ['masters', 'list'] });
      return result;
    },
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const groups = choices(useMasterList('CUSTOMER_GROUP', standardLists.isSuccess).data, GROUP_ROOT);
  const territories = choices(
    useMasterList('TERRITORY', standardLists.isSuccess).data,
    TERRITORY_ROOT,
  );
  // Nothing is chosen by the person yet: the usual one is shown until they pick another.
  const [pickedGroup, setPickedGroup] = useState<string | null>(null);
  const [pickedTerritory, setPickedTerritory] = useState<string | null>(null);
  const groupId = pickedGroup ?? preselected(groups, USUAL_GROUPS);
  const territoryId = pickedTerritory ?? preselected(territories, USUAL_TERRITORIES);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BusinessSetupFormValues>({
    resolver: zodResolver(businessSetupSchema),
    defaultValues: {
      bankName: '',
      accountName: '',
      accountNumber: '',
      confirmAccountNumber: '',
      ifsc: '',
      branch: '',
      termsName: 'Net 30',
      creditDays: 30,
    },
  });

  const [phase, setPhase] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What is already saved, so pressing "Try again" carries on instead of saving it twice.
  const [saved, setSaved] = useState<{ bankId: string | null; terms: boolean }>({
    bankId: null,
    terms: false,
  });
  const running = phase !== null;

  async function save(values: BusinessSetupFormValues) {
    setProblem(null);
    let { bankId, terms } = saved;
    try {
      if (hasBankDetails(values) && !bankId) {
        setPhase('Saving the bank account…');
        const bank = await companyApi.createBankAccount({
          bankName: values.bankName,
          accountName: ledgerNameFor(values),
          accountNumber: values.accountNumber,
          ifsc: values.ifsc,
          branch: values.branch,
          isDefault: true,
        });
        bankId = bank.id;
        setSaved((s) => ({ ...s, bankId: bank.id }));
      }
      if (!terms) {
        setPhase('Saving the payment terms…');
        await mastersApi.createPaymentTerms({
          name: values.termsName,
          creditDays: values.creditDays,
          isDefault: true,
        });
        terms = true;
        setSaved((s) => ({ ...s, terms: true }));
      }
      if (bankId) {
        setPhase('Sending the bank account to ERPNext…');
        await waitForBank(bankId);
      }
      if (groupId || territoryId) {
        setPhase('Saving the sales defaults…');
        await mastersApi.updateSettings({
          ...(groupId ? { defaultCustomerGroupId: groupId } : {}),
          ...(territoryId ? { defaultTerritoryId: territoryId } : {}),
        });
      }
      toast.success('Business details saved');
      // What the dashboard and the masters pages show has changed. (Not the one-time lists above:
      // asking again would only repeat the copy of ERPNext's standard lists.)
      void queryClient.invalidateQueries({ queryKey: ['masters'] });
      void queryClient.invalidateQueries({ queryKey: COMPANY_BANKS_QUERY_KEY });
      goOn();
    } catch (e) {
      setProblem(
        e instanceof StepProblem || e instanceof ApiClientError
          ? e.message
          : 'Something went wrong while saving. Please try again.',
      );
    } finally {
      setPhase(null);
    }
  }

  const listsLoading = standardLists.isFetching;
  const listsFailed = standardLists.isError;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Finish business setup</CardTitle>
        <CardDescription>
          Optional. Fill in what you have now and skip the rest: all of it can also be done later
          under Company and Default Masters.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(save)} noValidate className="space-y-5">
          <fieldset disabled={running} className="space-y-5">
            <Section
              title="Bank account"
              hint="Payments by bank transfer, cheque and UPI go to it. Leave it empty to add it later."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Bank Name" htmlFor="bankName" error={errors.bankName?.message}>
                  <Input id="bankName" placeholder="HDFC Bank" {...register('bankName')} />
                </FormField>
                <FormField
                  label="Account / Ledger Name"
                  htmlFor="accountName"
                  description="Name in the books. Left empty, it is the bank name followed by A/c."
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
                <FormField label="IFSC Code" htmlFor="ifsc" error={errors.ifsc?.message}>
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
              </div>
            </Section>

            <Section
              title="Payment terms"
              hint="How many days a customer gets to pay. New invoices use these unless you change them."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Payment Terms Name"
                  htmlFor="termsName"
                  error={errors.termsName?.message}
                >
                  <Input id="termsName" {...register('termsName')} />
                </FormField>
                <FormField
                  label="Credit Days"
                  htmlFor="creditDays"
                  error={errors.creditDays?.message}
                >
                  <Input
                    id="creditDays"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={365}
                    {...register('creditDays', { valueAsNumber: true })}
                  />
                </FormField>
              </div>
            </Section>

            <Section
              title="Sales defaults"
              hint="Used for a new customer when you do not choose a group or territory."
            >
              {listsLoading ? (
                <p className="flex items-center gap-2 text-xs text-slate-500" aria-live="polite">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Getting ERPNext&apos;s standard groups and territories…
                </p>
              ) : null}
              {listsFailed ? (
                <p role="alert" className="text-xs text-red-700">
                  Could not get ERPNext&apos;s standard groups and territories.{' '}
                  <button
                    type="button"
                    className="cursor-pointer font-medium underline"
                    onClick={() => void standardLists.refetch()}
                  >
                    Try again
                  </button>{' '}
                  or set them later under Default Masters.
                </p>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Default Customer Group" htmlFor="defaultCustomerGroup">
                  <Select
                    id="defaultCustomerGroup"
                    value={groupId}
                    disabled={running || groups.length === 0}
                    onChange={(e) => setPickedGroup(e.target.value)}
                  >
                    <option value="">Not selected</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Default Territory" htmlFor="defaultTerritory">
                  <Select
                    id="defaultTerritory"
                    value={territoryId}
                    disabled={running || territories.length === 0}
                    onChange={(e) => setPickedTerritory(e.target.value)}
                  >
                    <option value="">Not selected</option>
                    {territories.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
            </Section>
          </fieldset>

          {problem ? (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {problem}
            </p>
          ) : null}
          {phase ? (
            <p className="flex items-center gap-2 text-sm text-slate-600" aria-live="polite">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {phase}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <Button type="button" variant="outline" onClick={goOn} disabled={running}>
              Skip for now
            </Button>
            <Button type="submit" disabled={running}>
              {running ? 'Saving…' : problem ? 'Try again' : 'Save & Open Dashboard'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
