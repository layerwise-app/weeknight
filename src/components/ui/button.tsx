import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '~/lib/utils';

// A flat enamel sign (default), its outline, or tomato for what's hot.
// The styles are .btn in src/styles/app.css.
export const buttonVariants = cva('btn', {
  variants: {
    variant: { default: 'btn-main', outline: '', hot: 'btn-hot' },
    size: { default: '', small: 'btn-small', big: 'btn-big' }
  },
  defaultVariants: { variant: 'default', size: 'default' }
});

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...(asChild ? {} : { type: type ?? 'button' })} {...props} />;
}
