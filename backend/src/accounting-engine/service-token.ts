import { randomUUID } from 'node:crypto';
import { importPKCS8, SignJWT, type CryptoKey } from 'jose';

/** ADR-012: every call to the Wrapper carries a fresh Ed25519-signed token, valid for 2 minutes. */
export const SERVICE_TOKEN_ALG = 'EdDSA';
export const SERVICE_TOKEN_TTL = '2m';

export async function loadPrivateKey(pem: string): Promise<CryptoKey> {
  return importPKCS8(pem.replace(/\\n/g, '\n').trim(), SERVICE_TOKEN_ALG);
}

export interface TokenClaims {
  issuer: string;
  audience: string;
  tenantId: string;
  actingUserId?: string;
}

export function signServiceToken(key: CryptoKey, claims: TokenClaims): Promise<string> {
  const payload: Record<string, string> = { tid: claims.tenantId };
  if (claims.actingUserId) payload.uid = claims.actingUserId;
  return new SignJWT(payload)
    .setProtectedHeader({ alg: SERVICE_TOKEN_ALG })
    .setIssuer(claims.issuer)
    .setAudience(claims.audience)
    .setIssuedAt()
    .setExpirationTime(SERVICE_TOKEN_TTL)
    .setJti(randomUUID())
    .sign(key);
}
