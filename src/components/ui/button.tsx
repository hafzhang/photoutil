import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-sm)] text-sm font-semibold leading-none transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--ink)] text-white shadow-[var(--shadow-sm)] hover:bg-[var(--ink-hover)] hover:-translate-y-px',
        accent:
          'bg-[var(--brand)] text-white shadow-[var(--shadow-xs)] hover:bg-[var(--brand-dark)] hover:-translate-y-px',
        outline:
          'border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--surface-2)] hover:border-[#d9d0bf] hover:-translate-y-px',
        ghost: 'text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]',
        link: 'text-[var(--brand)] underline-offset-4 hover:underline',
        success: 'bg-[var(--success)] text-white hover:brightness-95',
        destructive: 'bg-[#b3261e] text-white hover:brightness-95',
      },
      size: {
        default: 'h-10 px-4',
        sm: 'h-8 px-3 text-[13px]',
        lg: 'h-12 px-6 text-[15px]',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
