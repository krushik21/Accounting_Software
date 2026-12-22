import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SetupStage = 'connect' | 'books' | 'business';

const STEPS: { id: SetupStage | 'saved'; label: string }[] = [
  { id: 'saved', label: 'Company saved' },
  { id: 'connect', label: 'Connect ERPNext' },
  { id: 'books', label: 'Set up books' },
  { id: 'business', label: 'Business details' },
];

/** Where the person is in adding a company: saved, connect, set up, then the optional details. */
export function SetupSteps({ stage }: { stage: SetupStage }) {
  const current = STEPS.findIndex((s) => s.id === stage);
  return (
    <ol className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Setup steps">
      {STEPS.map((step, i) => {
        const done = i < current;
        const here = i === current;
        return (
          <li
            key={step.id}
            aria-current={here ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2 text-sm',
              here ? 'font-semibold text-slate-900' : done ? 'text-slate-700' : 'text-slate-400',
            )}
          >
            <span
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-full border text-xs',
                done
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : here
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 bg-white',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : i + 1}
            </span>
            {step.label}
            {step.id === 'business' ? (
              <span className="text-xs font-normal text-slate-400">(optional)</span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
