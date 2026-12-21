import { Suspense } from 'react';
import { LoadingState } from '@/components/feedback/LoadingState';
import { LoginForm } from '@/features/auth/components/LoginForm';

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading sign in..." className="w-full max-w-md" />}>
      <LoginForm />
    </Suspense>
  );
}
