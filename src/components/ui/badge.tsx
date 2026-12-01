import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[var(--ink)] text-white',
        accent: 'border-[#f1ddd5] bg-[var(--brand-soft)] text-[var(--brand-dark)]',
        outline: 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]',
        success: 'border-[#cfe9da] bg-[var(--success-soft)] text-[var(--success)]',
        warning: 'border-[#f2e0b8] bg-[#fdf6e3] text-[#8a5a08]',
        danger: 'border-[#f5d0cc] bg-[#fdecea] text-[#b3261e]',
        info: 'border-[#cddcf7] bg-[#eef4ff] text-[#1d4ed8]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
