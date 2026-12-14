import { describe, it, expect } from 'vitest';
import { PasswordService } from './password.service.js';

describe('PasswordService (REQ-AUTH-001)', () => {
  const p = new PasswordService();

  it('hashes with Argon2id and never returns the plain password', async () => {
    const hash = await p.hash('a long admin password');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('a long admin password');
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await p.hash('a long admin password');
    expect(await p.verify(hash, 'a long admin password')).toBe(true);
    expect(await p.verify(hash, 'wrong password')).toBe(false);
  });

  it('returns false for an unknown user (no hash)', async () => {
    expect(await p.verify(null, 'anything')).toBe(false);
  });
});
