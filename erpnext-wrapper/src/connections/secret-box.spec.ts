import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { keyFromEnv, keyHint, openSecret, sealSecret } from './secret-box.js';

const key = keyFromEnv(randomBytes(32).toString('base64'));

describe('secret box', () => {
  it('stores a secret encrypted and gives it back', () => {
    const sealed = sealSecret('s3cret-value', key);
    expect(sealed).not.toContain('s3cret-value');
    expect(sealed.startsWith('v1:')).toBe(true);
    expect(openSecret(sealed, key)).toBe('s3cret-value');
  });

  it('does not repeat itself and refuses a wrong key or tampering', () => {
    expect(sealSecret('x', key)).not.toBe(sealSecret('x', key));
    const sealed = sealSecret('x', key);
    expect(() => openSecret(sealed, keyFromEnv(randomBytes(32).toString('base64')))).toThrow();
    const parts = sealed.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => openSecret(parts.join(':'), key)).toThrow();
  });

  it('needs a 32-byte key and shows only the last four characters', () => {
    expect(() => keyFromEnv(Buffer.from('short').toString('base64'))).toThrow();
    expect(keyHint('abcdef123456')).toBe('…3456');
  });
});
