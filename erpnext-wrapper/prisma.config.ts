import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` needs no database; migrate/db commands fail clearly if the URL is missing.
  datasource: { url: process.env.WRAPPER_DATABASE_URL ?? '' },
});
