import { useState } from 'react';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AuthPage, CodeField, nextOf, Trouble } from '~/components/auth';
import { Button } from '~/components/ui/button';
import { authClient, useSession } from '~/lib/auth-client';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/confirm')({
  validateSearch: nextOf,
  head: () => seo({ title: `Confirm your email: ${config.name}`, noindex: true }),
  component: ConfirmPage
});

function ConfirmPage() {
  const router = useRouter();
  const search = Route.useSearch();
  const { data, isPending, refetch } = useSession();
  const [otp, setOtp] = useState('');
  const email = data?.user.email ?? '';
  const done = () => router.history.push(search.next ?? '/');
  const verify = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.verifyEmail({ email, otp });
      if (error) throw new Error(error.code === 'TOO_MANY_ATTEMPTS' ? 'That’s 3 wrong tries. Send a new code.' : 'That code isn’t right, or it’s older than 5 minutes.');
    },
    onSuccess: async () => {
      await refetch();
      toast('Your email is confirmed.');
      done();
    }
  });
  const again = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' });
      if (error) throw new Error(error.message ?? 'The email didn’t go out. Try again in a minute.');
    },
    onSuccess: () => {
      verify.reset();
      setOtp('');
      toast(`A new code is on its way to ${email}.`);
    }
  });
  if (isPending) return <AuthPage title='Confirm your email' intro='Just a moment.'>{null}</AuthPage>;
  if (!data)
    return (
      <AuthPage title='Confirm your email' intro='Sign in first, so we know which address to confirm.'>
        <Link to='/sign-in' search={{ next: '/confirm' }} className='btn btn-main btn-big'>
          Sign in
        </Link>
      </AuthPage>
    );
  if (data.user.emailVerified)
    return (
      <AuthPage title='All confirmed' intro={`${email} is yours.`}>
        <Button size='big' onClick={done}>
          Go on
        </Button>
      </AuthPage>
    );
  return (
    <AuthPage title='Check your email' intro={<>We sent a code to <b>{email}</b>. It works for 5 minutes. Your account is ready either way; confirming lets you send invitations and reset the password.</>}>
      <form
        className='space-y-5'
        onSubmit={(e) => {
          e.preventDefault();
          verify.mutate();
        }}
      >
        <CodeField value={otp} onChange={setOtp} error={verify.error?.message} />
        <Trouble>{again.error?.message}</Trouble>
        <div className='flex flex-wrap gap-3'>
          <Button type='submit' size='big' disabled={otp.length !== 6 || verify.isPending}>
            {verify.isPending ? 'Checking…' : 'Confirm'}
          </Button>
          <Button size='big' variant='outline' onClick={done}>
            Later
          </Button>
        </div>
      </form>
      <button type='button' className='link mt-5 min-h-11' disabled={again.isPending} onClick={() => again.mutate()}>
        {again.isPending ? 'Sending…' : 'Send a new code'}
      </button>
    </AuthPage>
  );
}
