import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { connect, useKitchen } from '~/client/store';
import { AuthPage, Trouble } from '~/components/auth';
import { Button } from '~/components/ui/button';
import { useSession } from '~/lib/auth-client';
import { acceptInvitationFn, readInvitationFn } from '~/lib/kitchen.functions';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/join/$token')({
  loader: ({ params }) => readInvitationFn({ data: { token: params.token } }),
  head: () => {
    const h = seo({ title: `Join a kitchen: ${config.name}`, noindex: true });
    return { ...h, meta: [...h.meta, { name: 'referrer', content: 'no-referrer' }] };
  },
  component: JoinPage
});

function JoinPage() {
  const { token } = Route.useParams();
  const i = Route.useLoaderData();
  const navigate = useNavigate();
  const { data, isPending } = useSession();
  const { own, kitchen } = useKitchen();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  if (!i.ok)
    return (
      <AuthPage photo='vegetables' title='This link is used up' intro={i.message}>
        <Link to='/' className='btn btn-main btn-big'>
          Go to your own week
        </Link>
      </AuthPage>
    );
  const { from, kitchen: name } = i.value;
  const join = async () => {
    setState({ busy: true });
    try {
      const r = await acceptInvitationFn({ data: { token } });
      if (!r.ok) return setState({ error: r.message });
      await connect(r.value.kitchenId);
      void navigate({ to: '/' });
    } catch {
      setState({ error: 'We couldn’t reach the server. Check your signal and try again.' });
    }
  };
  return (
    <AuthPage photo='vegetables' title={`Cook with ${from}`} intro={<>{from} shares <b>{name}</b> with you: the recipes, the plan for the week, and 1 shopping list that you can both tick off.</>}>
      {data ? (
        <div className='space-y-4'>
          <p>
            You’re signed in as {data.user.email}.{own && !kitchen ? ' Recipes you added in this browser come along.' : ''}
          </p>
          <Trouble>{state.error}</Trouble>
          <Button size='big' disabled={state.busy} onClick={() => void join()}>
            {state.busy ? 'Joining…' : 'Join the kitchen'}
          </Button>
        </div>
      ) : (
        <div className='flex flex-wrap gap-3' aria-busy={isPending}>
          <Link to='/sign-up' search={{ next: `/join/${token}` }} className='btn btn-main btn-big'>
            Create an account to join
          </Link>
          <Link to='/sign-in' search={{ next: `/join/${token}` }} className='btn btn-big'>
            I have an account
          </Link>
        </div>
      )}
    </AuthPage>
  );
}
