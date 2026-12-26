import { useEffect } from 'react';
import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { Button } from '~/components/ui/button';

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => console.error(error), [error]);
  return (
    <main className='page grid min-h-svh content-center justify-items-start gap-6 py-16'>
      <h1 className='max-w-3xl text-5xl md:text-7xl'>Something boiled over</h1>
      <p className='max-w-xl text-xl'>This page couldn’t open. Your recipes, plan, and list are safe where they were.</p>
      <div className='flex flex-wrap gap-3'>
        <Button size='big' onClick={() => void router.invalidate()}>
          Try again
        </Button>
        <Link to='/' className='btn btn-big' reloadDocument>
          Go to this week
        </Link>
      </div>
    </main>
  );
}
