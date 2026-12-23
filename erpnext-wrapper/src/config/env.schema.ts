import { z } from 'zod';

/** Validated environment. The app refuses to start if anything required is missing or malformed. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Swagger UI for API testing. Off unless explicitly enabled.
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  PORT: z.coerce.number().int().positive().default(3002),
  WRAPPER_DATABASE_URL: z.string().startsWith('postgresql://'),
  ERPNEXT_BASE_URL: z.url(),
  ERPNEXT_SITE_NAME: z.string().min(1),
  ERPNEXT_API_KEY: z.string().default(''),
  ERPNEXT_API_SECRET: z.string().default(''),
  // Key for storing each company's ERPNext key and secret (32 bytes, base64). Make one with: openssl rand -base64 32
  TENANT_SECRET_KEY: z.string().default(''),
  // Local development only: allow http:// and internal addresses for a company's ERPNext address.
  ALLOW_PRIVATE_ERPNEXT_URLS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // The site helper on the ERPNext server (erpnext/helper): lets the app create a company's site.
  // Leave both empty to turn that off; the admin then pastes a key by hand.
  SITE_HELPER_URL: z.union([z.literal(''), z.url()]).default(''),
  SITE_HELPER_TOKEN: z.string().default(''),
  ERPNEXT_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  // ERPNext's first-time setup builds the chart of accounts and masters: allow longer than a normal call.
  ERPNEXT_SETUP_TIMEOUT_MS: z.coerce.number().int().positive().default(300000),
  SERVICE_AUTH_ALLOWED_ISSUERS: z
    .string()
    .min(1)
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  SERVICE_AUTH_AUDIENCE: z.string().min(1).default('erpnext-wrapper'),
  SERVICE_AUTH_PUBLIC_KEY_MAIN_BACKEND: z.string().default(''),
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
