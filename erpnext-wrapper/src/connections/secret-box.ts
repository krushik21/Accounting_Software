import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Encrypts a company's ERPNext key and secret before they are stored (AES-256-GCM).
 * Stored as `v1:<iv>:<tag>:<data>` (base64). The key comes from TENANT_SECRET_KEY (32 bytes, base64).
 */
export function keyFromEnv(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== 32) throw new Error('TENANT_SECRET_KEY must be 32 bytes, base64 encoded');
  return key;
}

export function sealSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64'),
    cipher.getAuthTag().toString('base64'),
    data.toString('base64'),
  ].join(':');
}

export function openSecret(sealed: string, key: Buffer): string {
  const [v, iv, tag, data] = sealed.split(':');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unknown secret format');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
    'utf8',
  );
}

/** Last 4 characters, safe to show: "…a1b2". */
export function keyHint(key: string): string {
  return key.length > 4 ? `…${key.slice(-4)}` : '…';
}
