import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const login = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/features/auth/services/auth-api', () => ({
  authApi: { login, me: vi.fn(), logout: vi.fn() },
}));

import { QueryProvider } from '@/providers/QueryProvider';
import { Toaster } from '@/components/feedback/Toaster';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { ApiClientError } from '@/services/api/api-error';

const renderIt = () =>
  render(
    <QueryProvider>
      <LoginForm />
      <Toaster />
    </QueryProvider>,
  );

const fill = () => {
  fireEvent.change(screen.getByLabelText(/Email Address/), {
    target: { value: 'test@example.com' },
  });
  fireEvent.change(document.getElementById('password')!, {
    target: { value: 'not-a-real-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
};

describe('Login feedback', () => {
  afterEach(cleanup);

  it('shows a success toast after signing in', async () => {
    login.mockResolvedValueOnce({ user: { id: 'u1', role: 'ADMIN' } });
    renderIt();
    fill();
    expect(await screen.findByText('Signed in')).toBeInTheDocument();
  });

  it('shows a refused sign-in as a toast, not as a box in the form', async () => {
    login.mockRejectedValueOnce(
      new ApiClientError({
        message: 'Invalid email or password',
        status: 401,
        code: 'UNAUTHENTICATED',
      }),
    );
    renderIt();
    fill();
    await waitFor(() => expect(screen.getByText('Invalid email or password')).toBeInTheDocument());
    // exactly one place shows it (the toast); the form no longer draws its own red box
    expect(screen.getAllByText('Invalid email or password')).toHaveLength(1);
  });

  it('the show / hide password button switches the field type', () => {
    renderIt();
    const field = document.getElementById('password') as HTMLInputElement;
    expect(field.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field.type).toBe('text');
  });
});
