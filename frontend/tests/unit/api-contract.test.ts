import { describe, expect, it } from 'vitest';
import type { components } from '@/types/api.generated';
import type {
  AddressInput,
  BankAccountInput,
  ContactInput,
} from '@/features/parties/types/party.types';
import type {
  CreateAttributeInput,
  CreateHsnCodeInput,
  CreateItemInput,
  UpdateItemInput,
} from '@/features/items/types/items.types';

/**
 * Compile-time contract check. `src/types/api.generated.ts` is generated from the backend's
 * committed openapi.json (yarn api:types). If a request type the frontend sends stops matching what
 * the backend accepts, `yarn typecheck` fails here, before the bug reaches a user.
 */
type Schemas = components['schemas'];
type Fits<Sent, Accepted> = [Sent] extends [Accepted] ? true : false;
type Assert<T extends true> = T;

export type _Contract = [
  Assert<Fits<CreateItemInput, Schemas['CreateItemDto']>>,
  Assert<Fits<UpdateItemInput, Schemas['UpdateItemDto']>>,
  Assert<Fits<CreateHsnCodeInput, Schemas['CreateHsnCodeDto']>>,
  Assert<Fits<CreateAttributeInput, Schemas['CreateAttributeDto']>>,
  Assert<Fits<AddressInput, Schemas['AddressInput']>>,
  Assert<Fits<ContactInput, Schemas['ContactInput']>>,
  Assert<Fits<BankAccountInput, Schemas['CreateCustomerBankAccountDto']>>,
  Assert<Fits<BankAccountInput, Schemas['CreateSupplierBankAccountDto']>>,
];

describe('API contract (types)', () => {
  it('is enforced by the TypeScript compiler (see the type assertions above)', () => {
    expect(true).toBe(true);
  });
});
