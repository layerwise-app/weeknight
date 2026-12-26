import type * as React from 'react';
import { cn } from '~/lib/utils';

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input className={cn('field', className)} {...props} />;
}
export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea className={cn('field', className)} {...props} />;
}
export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn('field', className)} {...props} />;
}

/** A label, its control, and a line of help or trouble under it. */
export function Field({ label, hint, error, children, className }: { label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className='mb-1.5 block font-semibold'>{label}</span>
      {children}
      {error ? (
        <span role='alert' className='mt-1.5 block font-semibold text-tomato'>
          {error}
        </span>
      ) : hint ? (
        <span className='hint mt-1.5 block'>{hint}</span>
      ) : null}
    </label>
  );
}
