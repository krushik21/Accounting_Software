export const publicEnv = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'Enterprise Accounting',
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api',
} as const;

/**
 * Server-side only environment configuration.
 * Never import this into Client Components.
 */
export function getServerEnv() {
  return {
    backendApiUrl: process.env.BACKEND_API_URL ?? 'http://localhost:3001/api',
  } as const;
}
