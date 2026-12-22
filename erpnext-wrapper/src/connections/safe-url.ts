import { HttpStatus } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ErrorCode, WrapperError } from '../common/error-codes.js';

function bad(message: string): WrapperError {
  return new WrapperError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST, false, [
    { field: 'baseUrl', issue: message },
  ]);
}

export function isPrivateAddress(ip: string): boolean {
  if (ip === '::1' || ip === '::' || ip.toLowerCase().startsWith('fe80') || /^f[cd]/i.test(ip))
    return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  const v4 = mapped ? mapped[1] : ip;
  const p = v4.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  const [a, b] = p;
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * The address is typed by a user and then called by our server, so it is checked first:
 * http(s) only, no login in the address, and (unless private addresses are allowed, for local
 * development) a public HTTPS address that does not resolve to an internal network.
 */
export async function assertSafeBaseUrl(raw: string, allowPrivate: boolean): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw bad('The ERPNext address is not a valid web address');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw bad('The ERPNext address must start with https://');
  if (url.username || url.password) throw bad('The ERPNext address must not contain a login');
  if (url.search || url.hash)
    throw bad('Give only the address, for example https://erp.example.com');
  if (!allowPrivate) {
    if (url.protocol !== 'https:') throw bad('The ERPNext address must start with https://');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host)
      ? [host]
      : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
    if (addresses.length === 0) throw bad('The ERPNext address could not be found');
    if (addresses.some(isPrivateAddress))
      throw bad('The ERPNext address points to an internal network, which is not allowed');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}
