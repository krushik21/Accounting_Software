import type { NextConfig } from 'next';

/**
 * The dev server refuses scripts requested from any address other than localhost, so a page opened
 * from another device (http://192.168.x.x:3000) shows but its buttons do nothing. List the addresses
 * testers use in ALLOWED_DEV_ORIGINS (comma separated host names or IPs, no port), e.g. 192.168.29.49.
 */
const allowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins,
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
