import { useState } from 'react';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useMutation } from '@tanstack/react-query';
import { AuthPage, nextOf, Trouble } from '~/components/auth';
import { Button } from '~/components/ui/button';
import { Field, Input } from '~/components/ui/input';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/sign-in')({
  validateSearch: nextOf,
  head: () => seo({ title: `Sign in: ${config.name}`, noindex: true }),
  component: SignInPage
});

function SignInPage() {
  const router = useRouter();
  const search = Route.useSearch();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signIn.email({ email, password });
      if (error) throw new Error(error.status === 401 ? 'That email and password don’t go together.' : (error.message ?? 'We couldn’t sign you in. Try again.'));
    },
    onSuccess: () => router.history.push(search.next ?? '/')
  });
  return (
    <AuthPage title='Sign in' intro='Your recipes, plan, and list, on this device too.'>
      <form
        className='space-y-5'
        onSubmit={(e) => {
          e.preventDefault();
          signIn.mutate();
        }}
      >
        <Field label='Email'>
          <Input type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label='Password'>
          <Input type='password' autoComplete='current-password' required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Trouble>{signIn.error?.message}</Trouble>
        <Button type='submit' size='big' className='w-full' disabled={signIn.isPending}>
          {signIn.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <p className='mt-6 flex flex-wrap gap-x-8 gap-y-2'>
        <Link to='/forgot-password' className='link inline-flex min-h-11 items-center'>
          Forgot the password
        </Link>
        <Link to='/sign-up' search={search} className='link inline-flex min-h-11 items-center'>
          Create an account
        </Link>
      </p>
    </AuthPage>
  );
}
