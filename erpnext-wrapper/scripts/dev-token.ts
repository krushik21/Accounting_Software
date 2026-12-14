/**
 * DEV ONLY: mints a 5-minute service token as if from the Main Backend, for Swagger UI testing ("Authorize" button).
 * Usage: yarn token:dev [tenantId]   (reads keys/main-backend.private.pem)
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';

async function main(): Promise<void> {
  const pem = readFileSync('keys/main-backend.private.pem', 'utf8');
  const key = await importPKCS8(pem, 'EdDSA');
  const tenantId = process.argv[2] ?? 'dev-tenant';
  const token = await new SignJWT({ tid: tenantId, uid: 'dev-user' })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setIssuer('main-backend')
    .setAudience('erpnext-wrapper')
    .setIssuedAt()
    .setExpirationTime('5m')
    .setJti(randomUUID())
    .sign(key);
  process.stdout.write(`${token}\n`);
}

void main();
