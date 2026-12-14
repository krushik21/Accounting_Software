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
  ACCOUNTING_ENGINE_AUDIENCE: z.string().min(1).default('erpnext-wrapper'),
  SERVICE_ID: z.string().min(1).default('main-backend'),
  SERVICE_PRIVATE_KEY: z.string().default(''),
  DEFAULT_TENANT_ID: z.string().min(1).default('dev-tenant'),
  // Admin login (REQ-AUTH-001/003, ADR-009). Secret signs user access tokens; separate from SERVICE_PRIVATE_KEY.
  AUTH_JWT_SECRET: z.string().min(32, 'AUTH_JWT_SECRET must be at least 32 characters'),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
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
