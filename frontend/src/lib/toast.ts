import { ApiClientError } from '@/services/api/api-error';

export type ToastKind = 'error' | 'success' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  lines: string[];
  reference?: string;
}

type Listener = (items: ToastItem[]) => void;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l(items);
}

export function subscribeToasts(l: Listener): () => void {
  listeners.add(l);
  l(items);
  return () => {
    listeners.delete(l);
  };
}

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(t: Omit<ToastItem, 'id'>, ms: number) {
  const id = nextId++;
  items = [...items.slice(-3), { ...t, id }];
  emit();
  setTimeout(() => dismissToast(id), ms);
}

export const toast = {
  success: (title: string) => push({ kind: 'success', title, lines: [] }, 4000),
  info: (title: string) => push({ kind: 'info', title, lines: [] }, 4000),
  error: (title: string, lines: string[] = [], reference?: string) =>
    push({ kind: 'error', title, lines, reference }, 9000),
  /** Shows a failed API call: the server's message, each detail, and a reference for support. */
  fromError(error: unknown, inlineFields: readonly string[] = []) {
    if (error instanceof ApiClientError) {
      const lines = error.details
        .filter((d) => d.issue !== error.message && !(d.field && inlineFields.includes(d.field)))
        .map((d) => `${d.field ? `${d.field}: ` : ''}${d.issue}`);
      toast.error(error.message, lines, error.correlationId);
    } else if (error instanceof Error) {
      toast.error(error.message);
    }
  },
};
