import { describe, it, expect } from 'vitest';
import { validateFirstAdmin } from './create-first-admin.js';

describe('first admin input (REQ-AUTH-004)', () => {
  it('accepts a valid admin', () => {
    expect(
      validateFirstAdmin({
        email: 'owner@example.com',
        fullName: 'Owner',
        password: 'a-strong-password',
      }),
    ).toEqual([]);
  });

  it('accepts an 8-character password', () => {
    expect(
      validateFirstAdmin({ email: 'owner@example.com', fullName: 'Owner', password: '12345678' }),
    ).toEqual([]);
  });

  it('rejects bad email, empty name and short password', () => {
    expect(validateFirstAdmin({ email: 'nope', fullName: ' ', password: 'short' })).toEqual([
      'email is not valid',
      'name is required',
      'password must be at least 8 characters',
    ]);
  });
});
