import { CanActivate, ExecutionContext, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { importSPKI, jwtVerify, type CryptoKey, type JWTPayload } from 'jose';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { IS_PUBLIC } from './public.decorator.js';

/** Algorithm agreed in ADR-012: Ed25519 signatures, caller keeps the private key. */
export const SERVICE_TOKEN_ALG = 'EdDSA';
/** Tokens older than this are rejected even if `exp` says otherwise. */
export const MAX_TOKEN_AGE = '5m';

export interface ServiceIdentity {
  serviceId: string;
  tenantId?: string;
  actingUserId?: string;
}

export type AuthedRequest = Request & { service?: ServiceIdentity };

/**
 * ADR-012: every call must carry `Authorization: Bearer <JWT>` signed by an allowed service.
 * Checks signature, issuer (allow-list), audience, expiry, max age, and that the `tid` claim
 * matches the X-Tenant-Id header when one is sent.
 */
@Injectable()
export class ServiceAuthGuard implements CanActivate {
  private readonly logger = new Logger(ServiceAuthGuard.name);
  private keys?: Map<string, CryptoKey>;

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = /^Bearer (.+)$/.exec(req.header('authorization') ?? '')?.[1];
    if (!token) throw unauthorized('Missing service token');

    const payload = await this.verify(token);
    const tenantHeader = req.header('x-tenant-id');
    const tid = typeof payload.tid === 'string' ? payload.tid : undefined;
    if (tenantHeader && tid !== tenantHeader) throw unauthorized('Tenant does not match token');

    req.service = {
      serviceId: payload.iss as string,
      tenantId: tid,
      actingUserId: typeof payload.uid === 'string' ? payload.uid : undefined,
    };
    return true;
  }

  private async verify(token: string): Promise<JWTPayload> {
    const keys = await this.loadKeys();
    const issuer = decodeIssuer(token);
    const key = issuer ? keys.get(issuer) : undefined;
    if (!key) throw unauthorized('Unknown or disallowed issuer');
    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: [SERVICE_TOKEN_ALG],
        issuer,
        audience: this.config.get('SERVICE_AUTH_AUDIENCE', { infer: true }),
        maxTokenAge: MAX_TOKEN_AGE,
        requiredClaims: ['exp', 'iat', 'jti'],
      });
      return payload;
    } catch (err) {
      this.logger.warn(`Rejected service token from ${issuer}: ${(err as Error).message}`);
      throw unauthorized('Invalid service token');
    }
  }

  /** Public keys per allowed issuer. Env name: SERVICE_AUTH_PUBLIC_KEY_<ISSUER_IN_UPPER_SNAKE>. */
  private async loadKeys(): Promise<Map<string, CryptoKey>> {
    if (this.keys) return this.keys;
    const map = new Map<string, CryptoKey>();
    for (const issuer of this.config.get('SERVICE_AUTH_ALLOWED_ISSUERS', { infer: true })) {
      const envName = `SERVICE_AUTH_PUBLIC_KEY_${issuer.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
      const pem = (process.env[envName] ?? '').replace(/\\n/g, '\n').trim();
      if (pem) map.set(issuer, await importSPKI(pem, SERVICE_TOKEN_ALG));
      else this.logger.warn(`No public key configured for allowed issuer "${issuer}" (${envName})`);
    }
    this.keys = map;
    return map;
  }
}

function decodeIssuer(token: string): string | undefined {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    );
    return typeof payload.iss === 'string' ? payload.iss : undefined;
  } catch {
    return undefined;
  }
}

function unauthorized(message: string): WrapperError {
  return new WrapperError(ErrorCode.UNAUTHORIZED_SERVICE, message, HttpStatus.UNAUTHORIZED);
}
