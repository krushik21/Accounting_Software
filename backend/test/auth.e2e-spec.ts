/**
 * Admin login end-to-end against a real PostgreSQL (REQ-AUTH-001..005).
 * Needs TEST_DATABASE_URL pointing at a throw-away database with migrations applied
 * (CI provides one; locally: see backend/README.md). Skipped when it is not set.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AccountingEngineClient } from '../src/accounting-engine/accounting-engine.client.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { createFirstAdmin } from '../src/cli/create-first-admin.js';

const DB = process.env.TEST_DATABASE_URL;
const OWNER = { email: 'Owner@Example.com', fullName: 'Owner', password: 'owner-password-123' };

describe.skipIf(!DB)('Admin login (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  const http = () => request(app.getHttpServer());

  function login(email: string, password: string) {
    return http().post('/api/auth/login').send({ email, password });
  }

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: DB,
      ACCOUNTING_ENGINE_URL: 'http://wrapper.test/api/v1',
      AUTH_JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-1234',
    });
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB! }) });
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AccountingEngineClient)
      .useValue({ ready: async () => ({ status: 'ready', checks: {} }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    await db.syncJob.deleteMany();
    await db.company.deleteMany();
    await db.refreshSession.deleteMany();
    await db.user.deleteMany();
    await createFirstAdmin(db, OWNER);
  });

  describe('REQ-AUTH-004 first admin', () => {
    it('is created once by the setup command; a second run is refused', async () => {
      const u = await db.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } });
      expect(u.role).toBe('ADMIN');
      expect(u.passwordHash).not.toContain(OWNER.password);
      await expect(createFirstAdmin(db, { ...OWNER, email: 'second@example.com' })).rejects.toThrow(
        /already exist/,
      );
    });

    it('has no public sign-up endpoint', async () => {
      await http().post('/api/auth/register').send(OWNER).expect(404);
    });
  });

  describe('REQ-AUTH-001 login', () => {
    it('logs in with email (any case) + password and returns tokens', async () => {
      const res = await login('OWNER@example.com', OWNER.password).expect(200);
      expect(res.body.data).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
        user: { email: 'owner@example.com', role: 'ADMIN' },
      });
      expect(res.body.data.accessToken).toBeTruthy();
      expect(res.body.data.refreshToken).toBeTruthy();
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('wrong password and unknown email give the same 401', async () => {
      const a = await login(OWNER.email, 'wrong-password').expect(401);
      const b = await login('nobody@example.com', 'whatever').expect(401);
      expect(a.body.error).toEqual(b.body.error);
      expect(a.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('locks the account after 5 wrong passwords, even for the right one, until another admin unlocks it (REQ-AUTH-008)', async () => {
      const ownerAuthHeader = `Bearer ${(await login(OWNER.email, OWNER.password)).body.data.accessToken}`;
      await http()
        .post('/api/admin-users')
        .set('Authorization', ownerAuthHeader)
        .send({ email: 'locked@example.com', fullName: 'Locked', password: 'locked-password-1' })
        .expect(201);
      for (let i = 0; i < 5; i++) await login('locked@example.com', 'wrong-password').expect(401);
      const refused = await login('locked@example.com', 'locked-password-1').expect(429);
      expect(refused.body.error.code).toBe('ACCOUNT_LOCKED');
      expect(refused.body.error.message).toMatch(/Try again in 15 minutes/);
      const who = await db.user.findUniqueOrThrow({ where: { email: 'locked@example.com' } });
      await http()
        .post(`/api/admin-users/${who.id}/unlock`)
        .set('Authorization', ownerAuthHeader)
        .expect(200);
      await login('locked@example.com', 'locked-password-1').expect(200);
    });

    it('a good sign-in clears the wrong-password count', async () => {
      for (let i = 0; i < 4; i++) await login(OWNER.email, 'wrong-password').expect(401);
      await login(OWNER.email, OWNER.password).expect(200);
      for (let i = 0; i < 4; i++) await login(OWNER.email, 'wrong-password').expect(401);
      await login(OWNER.email, OWNER.password).expect(200);
    });

    it('the lock ends by itself once its time has passed', async () => {
      for (let i = 0; i < 5; i++) await login(OWNER.email, 'wrong-password').expect(401);
      await login(OWNER.email, OWNER.password).expect(429);
      await db.user.update({
        where: { email: 'owner@example.com' },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      await login(OWNER.email, OWNER.password).expect(200);
    });

    it('rejects a malformed request with 400', async () => {
      await http().post('/api/auth/login').send({ email: 'not-an-email' }).expect(400);
    });

    it('protects routes: no token or a bad token is 401; health stays public', async () => {
      await http().get('/api/auth/me').expect(401);
      await http().get('/api/auth/me').set('Authorization', 'Bearer garbage').expect(401);
      await http().get('/api/health').expect(200);
    });
  });

  describe('REQ-AUTH-002 admins only', () => {
    it('/auth/me shows the ADMIN role', async () => {
      const { body } = await login(OWNER.email, OWNER.password);
      const me = await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${body.data.accessToken}`)
        .expect(200);
      expect(me.body.data).toMatchObject({
        email: 'owner@example.com',
        role: 'ADMIN',
        isActive: true,
      });
    });
  });

  describe('REQ-AUTH-003 session length, refresh, logout', () => {
    it('refresh rotates the token: the new one works, the old one does not', async () => {
      const { body } = await login(OWNER.email, OWNER.password);
      const first = body.data.refreshToken;
      const r1 = await http().post('/api/auth/refresh').send({ refreshToken: first }).expect(200);
      expect(r1.body.data.refreshToken).not.toBe(first);
      await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${r1.body.data.accessToken}`)
        .expect(200);
      await http().post('/api/auth/refresh').send({ refreshToken: first }).expect(401);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: r1.body.data.refreshToken })
        .expect(200);
    });

    it('stores only a hash of the refresh token, valid for 7 days', async () => {
      const { body } = await login(OWNER.email, OWNER.password);
      const s = await db.refreshSession.findFirstOrThrow();
      expect(s.tokenHash).not.toBe(body.data.refreshToken);
      const days = (s.expiresAt.getTime() - s.createdAt.getTime()) / 86_400_000;
      expect(days).toBeGreaterThan(6.99);
      expect(days).toBeLessThan(7.01);
    });

    it('logout ends access at once (access and refresh tokens both stop working)', async () => {
      const { body } = await login(OWNER.email, OWNER.password);
      const auth = `Bearer ${body.data.accessToken}`;
      await http().post('/api/auth/logout').set('Authorization', auth).expect(200);
      await http().get('/api/auth/me').set('Authorization', auth).expect(401);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: body.data.refreshToken })
        .expect(401);
    });

    it('an expired session is refused', async () => {
      const { body } = await login(OWNER.email, OWNER.password);
      await db.refreshSession.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${body.data.accessToken}`)
        .expect(401);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: body.data.refreshToken })
        .expect(401);
    });
  });

  describe('REQ-AUTH-005 admins manage admins', () => {
    async function ownerAuth() {
      const { body } = await login(OWNER.email, OWNER.password);
      return `Bearer ${body.data.accessToken}`;
    }

    it('creates an admin who can then log in; duplicates are refused', async () => {
      const auth = await ownerAuth();
      const created = await http()
        .post('/api/admin-users')
        .set('Authorization', auth)
        .send({
          email: 'Accounts@Example.com',
          fullName: 'Accounts',
          password: 'accounts-password-1',
        })
        .expect(201);
      expect(created.body.data).toMatchObject({
        email: 'accounts@example.com',
        role: 'ADMIN',
        isActive: true,
      });
      const row = await db.user.findUniqueOrThrow({ where: { email: 'accounts@example.com' } });
      const owner = await db.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } });
      expect(row.createdById).toBe(owner.id);
      await login('accounts@example.com', 'accounts-password-1').expect(200);
      const dup = await http()
        .post('/api/admin-users')
        .set('Authorization', auth)
        .send({ email: 'accounts@example.com', fullName: 'Again', password: 'accounts-password-1' })
        .expect(409);
      expect(dup.body.error.code).toBe('DUPLICATE');
      const list = await http().get('/api/admin-users').set('Authorization', auth).expect(200);
      expect(list.body.data.map((u: { email: string }) => u.email)).toEqual([
        'owner@example.com',
        'accounts@example.com',
      ]);
    });

    it('refuses a password shorter than 8 characters (accepts 8)', async () => {
      const auth = await ownerAuth();
      await http()
        .post('/api/admin-users')
        .set('Authorization', auth)
        .send({ email: 'x@example.com', fullName: 'X', password: '1234567' })
        .expect(400);
      await http()
        .post('/api/admin-users')
        .set('Authorization', auth)
        .send({ email: 'x@example.com', fullName: 'X', password: '12345678' })
        .expect(201);
    });

    it('disabling an admin cuts their access at once; re-enabling restores login', async () => {
      const auth = await ownerAuth();
      const created = await http()
        .post('/api/admin-users')
        .set('Authorization', auth)
        .send({ email: 'staff@example.com', fullName: 'Staff', password: 'staff-password-12' });
      const id = created.body.data.id;
      const staff = await login('staff@example.com', 'staff-password-12');
      const staffAuth = `Bearer ${staff.body.data.accessToken}`;
      await http().get('/api/auth/me').set('Authorization', staffAuth).expect(200);

      await http()
        .patch(`/api/admin-users/${id}`)
        .set('Authorization', auth)
        .send({ isActive: false })
        .expect(200);
      await http().get('/api/auth/me').set('Authorization', staffAuth).expect(401);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: staff.body.data.refreshToken })
        .expect(401);
      await login('staff@example.com', 'staff-password-12').expect(401);

      await http()
        .patch(`/api/admin-users/${id}`)
        .set('Authorization', auth)
        .send({ isActive: true })
        .expect(200);
      await login('staff@example.com', 'staff-password-12').expect(200);
    });

    it('an admin cannot disable themselves (so the last admin is never locked out)', async () => {
      const auth = await ownerAuth();
      const owner = await db.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } });
      const res = await http()
        .patch(`/api/admin-users/${owner.id}`)
        .set('Authorization', auth)
        .send({ isActive: false })
        .expect(409);
      expect(res.body.error.code).toBe('CONFLICT_STATE');
    });

    it('unknown id is 404, bad id is 400', async () => {
      const auth = await ownerAuth();
      await http()
        .patch('/api/admin-users/00000000-0000-4000-8000-000000000000')
        .set('Authorization', auth)
        .send({ isActive: false })
        .expect(404);
      await http()
        .patch('/api/admin-users/not-a-uuid')
        .set('Authorization', auth)
        .send({ isActive: false })
        .expect(400);
    });
  });
});
