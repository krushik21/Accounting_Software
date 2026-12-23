import type { Party } from '../types/party.types';

/** Why a record did not reach accounting, in words, without the technical code in front. */
export function syncProblem(party: Pick<Party, 'syncStatus' | 'syncError'>): string | null {
  if (party.syncStatus !== 'FAILED' && party.syncStatus !== 'RETRY_REQUIRED') return null;
  return party.syncError?.replace(/^[A-Z_]+:\s*/, '') ?? 'Accounting did not accept this record.';
}
