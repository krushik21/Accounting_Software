'use client';

import { IconButton } from '@/components/ui/icon-button';
import { Pencil, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import { GST_STATES, maskAccountNumber } from '@/lib/validators/india';
import { useParty, usePartyChildMutation, useRetryBankSync } from '../hooks/useParties';
import type { PartyAddress, PartyBankAccount, PartyContact, PartyKind } from '../types/party.types';

import { syncProblem } from './SyncProblem';
import { AddressDrawer, BankDrawer, ContactDrawer, asError } from './PartyChildDrawers';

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
          {party && syncProblem(party) ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              <p className="font-medium">Not saved in accounting yet</p>
              <p>{syncProblem(party)}</p>
              <p className="mt-1 text-red-600">
                Correct it (the address is below, other details with the pencil in the list) and it
                is sent again.
              </p>
            </div>
          ) : null}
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
                            <IconButton
                              variant="outline"
                              size="sm"
                              label="Edit address"
                              icon={Pencil}
                              onClick={() => setChild({ type: 'address', row: a })}
                            />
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
                            <IconButton
                              variant="outline"
                              size="sm"
                              label="Edit contact"
                              icon={Pencil}
                              onClick={() => setChild({ type: 'contact', row: c })}
                            />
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
                              <IconButton
                                variant="outline"
                                size="sm"
                                label="Retry bank account sync"
                                icon={RefreshCw}
                                onClick={() => retryBank.mutate(b.id)}
                                disabled={retryBank.isPending}
                              />
                            ) : null}
                            <IconButton
                              variant="outline"
                              size="sm"
                              label="Edit bank account"
                              icon={Pencil}
                              onClick={() => setChild({ type: 'bank', row: b })}
                            />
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
