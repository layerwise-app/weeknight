import type { ReactNode } from 'react';
import { cn } from '~/lib/utils';
import { Photo } from './photo';
import { Page } from './shell';
import { Field, Input } from './ui/input';

/** Sign-in, sign-up, and their relatives: a photo, and 1 short form. */
export function AuthPage({ title, intro, children, photo = 'tomatoes' }: { title: string; intro: ReactNode; children: ReactNode; photo?: string }) {
  return (
    <Page className='grid md:grid-cols-[1fr_1.1fr]'>
      <Photo name={photo} sizes='(min-width: 768px) 46vw, 100vw' first className='h-44 w-full md:h-full md:max-h-[52rem] md:min-h-[42rem]' />
      <div className='page flex flex-col justify-center py-10'>
        <div className='w-full max-w-lg'>
          <h1 className='text-5xl lg:text-6xl'>{title}</h1>
          <div className='mt-3 mb-7 text-lg'>{intro}</div>
          {children}
        </div>
      </div>
    </Page>
  );
}

export function CodeField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label='The 6-digit code' error={error}>
      <Input required inputMode='numeric' autoComplete='one-time-code' pattern='[0-9]{6}' maxLength={6} value={value} aria-invalid={Boolean(error)} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} className='num max-w-64 text-3xl font-bold tracking-[0.3em]' />
    </Field>
  );
}

export const Trouble = ({ children, className }: { children?: ReactNode; className?: string }) =>
  children ? (
    <p role='alert' className={cn('font-semibold text-tomato', className)}>
      {children}
    </p>
  ) : null;

/** Only pages of this site can be a next step. */
export const nextOf = (s: Record<string, unknown>): { next?: string } => (typeof s.next === 'string' && /^\/(?![/\\])[\w\-/.~]*$/.test(s.next) ? { next: s.next } : {});
