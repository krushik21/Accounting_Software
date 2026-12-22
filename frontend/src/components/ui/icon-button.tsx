import type { LucideIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';

const SIZE = {
  /** Dense table rows. Still a 32px target. */
  sm: { box: 'h-8 w-8 p-0', icon: 'h-4 w-4' },
  /** Forms and headers: a 36px target, same height as an input. */
  md: { box: 'h-9 w-9 p-0', icon: 'h-[18px] w-[18px]' },
} as const;

const TONE = {
  ghost: buttonVariants({ variant: 'ghost' }),
  outline: buttonVariants({ variant: 'outline' }),
  /** Removing something: neutral until hovered, then red. */
  danger:
    'text-slate-500 hover:bg-red-50 hover:text-red-600 focus-visible:ring-red-600 inline-flex items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
} as const;

export interface IconButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label'
> {
  /** What it does, in words. Read by screen readers and shown as the tooltip. */
  label: string;
  icon: LucideIcon;
  variant?: keyof typeof TONE;
  size?: keyof typeof SIZE;
}

/** The one way to draw an icon-only button: a proper tap target, a focus ring, a name. */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    { label, icon: Icon, variant = 'ghost', size = 'md', className, type = 'button', ...props },
    ref,
  ) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(TONE[variant], SIZE[size].box, 'shrink-0', className)}
      {...props}
    >
      <Icon className={SIZE[size].icon} aria-hidden="true" />
    </button>
  ),
);
IconButton.displayName = 'IconButton';
