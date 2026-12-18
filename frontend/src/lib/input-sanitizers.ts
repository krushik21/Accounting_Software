import type React from 'react';

export function allowDigitsOnly(event: React.FormEvent<HTMLInputElement>): void {
  const input = event.currentTarget;
  input.value = input.value.replace(/[^0-9]/g, '');
}

export function allowAlphanumericUpperOnly(event: React.FormEvent<HTMLInputElement>): void {
  const input = event.currentTarget;
  input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
