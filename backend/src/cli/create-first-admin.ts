/**
 * REQ-AUTH-004: create the FIRST admin. Run once on the server:
 *   yarn admin:create
 * Reads ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD from the environment, or asks for them.
 * Refuses to run if any user already exists (further admins are added through the API, REQ-AUTH-005).
 */
import 'dotenv/config';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import { PrismaClient } from '../generated/prisma/client.js';
import { MIN_PASSWORD_LENGTH } from '../admin-users/dto/admin-user.dto.js';

export interface FirstAdminInput {
  email: string;
  fullName: string;
  password: string;
}

export function validateFirstAdmin(input: FirstAdminInput): string[] {
  const errors: string[] = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) errors.push('email is not valid');
  if (!input.fullName.trim()) errors.push('name is required');
  if (input.password.length < MIN_PASSWORD_LENGTH)
    errors.push(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  return errors;
}

export async function createFirstAdmin(
  prisma: PrismaClient,
  input: FirstAdminInput,
): Promise<{ id: string; email: string }> {
  const errors = validateFirstAdmin(input);
  if (errors.length) throw new Error(errors.join('; '));
  const email = input.email.trim().toLowerCase();
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  return prisma.$transaction(async (tx) => {
    if ((await tx.user.count()) > 0) {
      throw new Error(
        'Users already exist. Add more admins through the API (POST /api/admin-users) instead.',
      );
    }
    const user = await tx.user.create({
      data: { email, fullName: input.fullName.trim(), passwordHash, role: 'ADMIN' },
    });
    return { id: user.id, email: user.email };
  });
}

async function ask(): Promise<FirstAdminInput> {
  const env = process.env;
  if (env.ADMIN_EMAIL && env.ADMIN_NAME && env.ADMIN_PASSWORD) {
    return { email: env.ADMIN_EMAIL, fullName: env.ADMIN_NAME, password: env.ADMIN_PASSWORD };
  }
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const email = env.ADMIN_EMAIL ?? (await rl.question('Admin email: '));
    const fullName = env.ADMIN_NAME ?? (await rl.question('Admin full name: '));
    const password =
      env.ADMIN_PASSWORD ??
      (await rl.question(`Password (min ${MIN_PASSWORD_LENGTH} chars, shown as typed): `));
    return { email, fullName, password };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (see backend/.env.example)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const created = await createFirstAdmin(prisma, await ask());
    console.log(
      `First admin created: ${created.email} (id ${created.id}). Log in with POST /api/auth/login.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

// Run only when executed directly, not when imported by tests.
if (process.argv[1]?.endsWith('create-first-admin.js')) {
  main().catch((e: unknown) => {
    console.error(`Failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
