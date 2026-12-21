import { z } from 'zod';

/** Validated environment. The app refuses to start if anything required is missing or malformed. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Swagger UI for API testing. Off unless explicitly enabled.
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().startsWith('postgresql://'),
  ACCOUNTING_ENGINE_URL: z.url(),
  ACCOUNTING_ENGINE_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  // Company setup may run ERPNext's first-time setup (a few minutes); must exceed the Wrapper's ERPNEXT_SETUP_TIMEOUT_MS.
  ACCOUNTING_ENGINE_SETUP_TIMEOUT_MS: z.coerce.number().int().positive().default(330000),
  ACCOUNTING_ENGINE_AUDIENCE: z.string().min(1).default('erpnext-wrapper'),
  SERVICE_ID: z.string().min(1).default('main-backend'),
  SERVICE_PRIVATE_KEY: z.string().default(''),
  DEFAULT_TENANT_ID: z.string().min(1).default('dev-tenant'),
  // Admin login (REQ-AUTH-001/003, ADR-009). Secret signs user access tokens; separate from SERVICE_PRIVATE_KEY.
  AUTH_JWT_SECRET: z.string().min(32, 'AUTH_JWT_SECRET must be at least 32 characters'),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  // Sync worker (outbox, ADR-007 / REQ-ARC-014): sends queued changes to accounting in the background.
  SYNC_WORKER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  // Lets an admin load sample documents into the company they are in (the Overview page button).
  // Keep it off on a real company: the documents are real entries in the books.
  ALLOW_DEMO_DATA: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SYNC_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  SYNC_RETRY_BASE_MS: z.coerce.number().int().positive().default(5000),
  SYNC_RETRY_MAX_MS: z.coerce.number().int().positive().default(900000),
  SYNC_STALE_LOCK_MS: z.coerce.number().int().positive().default(600000),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}
