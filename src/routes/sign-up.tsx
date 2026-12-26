import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useMutation } from '@tanstack/react-query';
import { useKitchen } from '~/client/store';
import { AuthPage, nextOf, Trouble } from '~/components/auth';
import { Button } from '~/components/ui/button';
import { Field, Input } from '~/components/ui/input';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/sign-up')({
  validateSearch: nextOf,
  head: () => seo({ title: `Create an account: ${config.name}`, noindex: true }),
  component: SignUpPage
});

function SignUpPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { own, kitchen } = useKitchen();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signUp = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signUp.email({ name: name.trim(), email, password });
      if (error) throw new Error(error.message ?? 'We couldn’t make the account. Try again.');
    },
    onSuccess: () => {
      track('signup_completed', { method: 'password' });
      return navigate({ to: '/confirm', search });
    }
  });
  return (
    <AuthPage title='Create an account' intro={own && !kitchen ? 'Everything you changed in this browser comes along: recipes, plan, list, and photos.' : `Your kitchen on every device, shared with up to ${config.limits.kitchenMembers} people.`}>
      <form
        className='space-y-5'
        onSubmit={(e) => {
          e.preventDefault();
          signUp.mutate();
        }}
      >
        <Field label='Your name' hint='The people in your kitchen see it.'>
          <Input autoComplete='name' required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label='Email'>
          <Input type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label='Password' hint='At least 8 characters.'>
          <Input type='password' autoComplete='new-password' minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Trouble>{signUp.error?.message}</Trouble>
        <Button type='submit' size='big' className='w-full' disabled={signUp.isPending}>
          {signUp.isPending ? 'Creating it…' : 'Create the account'}
        </Button>
      </form>
      <p className='mt-6'>
        Already have an account?{' '}
        <Link to='/sign-in' search={search} className='link'>
          Sign in
        </Link>
      </p>
    </AuthPage>
  );
}
