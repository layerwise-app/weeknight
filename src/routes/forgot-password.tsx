import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation } from '@tanstack/react-query';
import { AuthPage, CodeField, Trouble } from '~/components/auth';
import { Button } from '~/components/ui/button';
import { Field, Input } from '~/components/ui/input';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/forgot-password')({
  head: () => seo({ title: `Reset your password: ${config.name}`, noindex: true }),
  component: ForgotPasswordPage
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const ask = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.requestPasswordReset({ email });
      if (error) throw new Error(error.message ?? 'The email didn’t go out. Try again in a minute.');
    }
  });
  const reset = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.resetPassword({ email, otp, password });
      if (error) throw new Error(/password/i.test(error.message ?? '') ? error.message : error.code === 'TOO_MANY_ATTEMPTS' ? 'That’s 3 wrong tries. Send a new code.' : 'That code isn’t right, or it’s older than 5 minutes.');
    }
  });
  if (reset.isSuccess)
    return (
      <AuthPage title='New password, saved' intro='Sign in with it from now on.'>
        <Link to='/sign-in' className='btn btn-main btn-big'>
          Sign in
        </Link>
      </AuthPage>
    );
  if (ask.isSuccess)
    return (
      <AuthPage title='Choose a new one' intro={<>If <b>{email}</b> has an account, a code is on its way. It works for 5 minutes.</>}>
        <form
          className='space-y-5'
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
        >
          <CodeField value={otp} onChange={setOtp} />
          <Field label='New password' hint='At least 8 characters.'>
            <Input type='password' autoComplete='new-password' minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Trouble>{reset.error?.message}</Trouble>
          <Button type='submit' size='big' className='w-full' disabled={reset.isPending || otp.length !== 6}>
            {reset.isPending ? 'Saving…' : 'Save the new password'}
          </Button>
        </form>
        <button
          type='button'
          className='link mt-5 min-h-11'
          onClick={() => {
            setOtp('');
            reset.reset();
            ask.reset();
          }}
        >
          Send a new code, or use another address
        </button>
      </AuthPage>
    );
  return (
    <AuthPage title='Forgot it? It happens' intro='We’ll email you a 6-digit code to set a new password.'>
      <form
        className='space-y-5'
        onSubmit={(e) => {
          e.preventDefault();
          ask.mutate();
        }}
      >
        <Field label='Email'>
          <Input type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Trouble>{ask.error?.message}</Trouble>
        <Button type='submit' size='big' className='w-full' disabled={ask.isPending}>
          {ask.isPending ? 'Sending…' : 'Send the code'}
        </Button>
      </form>
      <Link to='/sign-in' className='link mt-6 inline-flex min-h-11 items-center'>
        Back to sign in
      </Link>
    </AuthPage>
  );
}
