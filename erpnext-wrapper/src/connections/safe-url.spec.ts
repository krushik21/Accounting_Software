import { describe, it, expect } from 'vitest';
import { assertSafeBaseUrl, isPrivateAddress } from './safe-url.js';

describe('assertSafeBaseUrl', () => {
  it('accepts a public https address and tidies it', async () => {
    await expect(assertSafeBaseUrl(' https://1.1.1.1/ ', false)).resolves.toBe('https://1.1.1.1');
  });

  it.each([
    ['not a url'],
    ['ftp://1.1.1.1'],
    ['http://1.1.1.1'],
    ['https://user:pw@1.1.1.1'],
    ['https://1.1.1.1/?a=1'],
    ['https://127.0.0.1'],
    ['https://10.0.0.5'],
    ['https://169.254.169.254'],
    ['https://192.168.1.10'],
    ['https://[::1]'],
  ])('refuses %s in production', async (u) => {
    await expect(assertSafeBaseUrl(u, false)).rejects.toThrow();
  });

  it('allows http and local addresses for local development only', async () => {
    await expect(assertSafeBaseUrl('http://localhost:8080', true)).resolves.toBe(
      'http://localhost:8080',
    );
    await expect(assertSafeBaseUrl('http://127.0.0.1:8080/', true)).resolves.toBe(
      'http://127.0.0.1:8080',
    );
  });

  it('knows private ranges', () => {
    expect(isPrivateAddress('172.20.1.1')).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
    expect(isPrivateAddress('::ffff:10.0.0.1')).toBe(true);
  });
});
