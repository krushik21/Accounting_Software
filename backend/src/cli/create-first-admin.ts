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

/** Reads a line without echoing it (for the password). Falls back to a plain prompt when not a terminal. */
async function askHidden(question: string): Promise<string> {
  if (!stdin.isTTY) {
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      return await rl.question(question);
    } finally {
      rl.close();
    }
  }
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          done();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          done();
          reject(new Error('Cancelled'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    const done = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on('data', onData);
  });
}

async function ask(): Promise<FirstAdminInput> {
  const env = process.env;
  if (env.ADMIN_EMAIL && env.ADMIN_NAME && env.ADMIN_PASSWORD) {
    return { email: env.ADMIN_EMAIL, fullName: env.ADMIN_NAME, password: env.ADMIN_PASSWORD };
  }
  const rl = createInterface({ input: stdin, output: stdout });
  let email: string;
  let fullName: string;
  try {
    email = env.ADMIN_EMAIL ?? (await rl.question('Admin email: '));
    fullName = env.ADMIN_NAME ?? (await rl.question('Admin full name: '));
  } finally {
    rl.close();
  }
  if (env.ADMIN_PASSWORD) return { email, fullName, password: env.ADMIN_PASSWORD };
  const password = await askHidden(`Password (min ${MIN_PASSWORD_LENGTH} characters, not shown): `);
  const again = await askHidden('Repeat password: ');
  if (password !== again) throw new Error('Passwords do not match');
  return { email, fullName, password };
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
