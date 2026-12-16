import { describe, expect, it } from 'vitest';
import { loginSchema } from '@/features/auth/schemas/auth.schema';

describe('loginSchema', () => {
  it('accepts valid email, password, and rememberMe flag', () => {
    const result = loginSchema.safeParse({
      email: 'accounts@textile.in',
      password: 'Password123!',
      rememberMe: true,
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid email and empty password', () => {
    const result = loginSchema.safeParse({
      email: 'not-an-email',
      password: '',
      rememberMe: false,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths).toContain('email');
      expect(paths).toContain('password');
    }
  });
});
