import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useRouter, type AnyRoute, type AnyRouter } from '@tanstack/react-router';
import { connect, checkDay, disconnect, forgetRemoved, openKitchen, syncNow, useKitchen, useNet, useRemoved } from '~/client/store';
import { useSession as useCooking } from '~/client/cook';
import { readRecipe } from '~/client/store';
import { useSession } from '~/lib/auth-client';
import { cn } from '~/lib/utils';
import { config } from '~/weeknight.config';
import { StartOffer } from './fresh';

const TABS = [
  { to: '/', label: 'Week' },
  { to: '/recipes', label: 'Recipes' },
  { to: '/list', label: 'List' },
  { to: '/kitchen', label: 'Kitchen' }
] as const;

/** Saves every page's code and the fonts, so all of it opens without a signal. */
async function keepForOffline(router: AnyRouter) {
  await navigator.serviceWorker.register('/sw.js');
  const { active } = await navigator.serviceWorker.ready;
  await Promise.all(Object.values(router.routesById as Record<string, AnyRoute>).map((r) => router.loadRouteChunk(r)));
  const urls = performance.getEntriesByType('resource').map((e) => e.name);
  active?.postMessage({ keep: urls.filter((u) => u.startsWith(`${location.origin}/assets/`)) });
}

/** Opens the browser's kitchen and keeps it in step with the server. */
export function KitchenSync() {
  const router = useRouter();
  const { data: session, isPending, error } = useSession();
  const userId = session?.user.id;
  const name = session?.user.name;
  // Someone opening an invitation gets that kitchen, not a new one of their own.
  const joining = useLocation({ select: (l) => l.pathname.startsWith('/join/') });
  useEffect(() => {
    openKitchen();
    try {
      // public/sw.js sends pages it doesn't have through here.
      const go = JSON.parse(sessionStorage.getItem('weeknight:go') ?? 'null');
      sessionStorage.removeItem('weeknight:go');
      if (typeof go === 'string' && /^\/(?!\/)/.test(go) && location.pathname === '/') setTimeout(() => void router.navigate({ href: go, replace: true }));
    } catch {
      // Home is fine too.
    }
    if ('serviceWorker' in navigator && import.meta.env.PROD) void keepForOffline(router).catch(() => {});
  }, [router]);
  useEffect(() => {
    if (!config.features.accounts || isPending) return;
    if (userId) {
      if (!joining) void connect(undefined, name).catch(() => {});
    }
    // No signal isn't a sign-out.
    else if (!error && navigator.onLine) disconnect();
  }, [userId, name, isPending, error, joining]);
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState !== 'visible') return;
      checkDay();
      void syncNow();
    };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', seen);
    const day = setInterval(checkDay, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', seen);
      clearInterval(day);
    };
  }, []);
  return null;
}

function NetNote() {
  const net = useNet();
  const { kitchen } = useKitchen();
  if (net === 'full') return <span className='font-semibold text-tomato'>This browser is out of space. Export your kitchen.</span>;
  if (!kitchen) return null;
  if (net === 'waiting') return <span className='font-semibold'>Saved here. Will sync when there’s a signal.</span>;
  return null;
}

export function Header() {
  const path = useLocation({ select: (l) => l.pathname });
  const { data: session } = useSession();
  const { kitchen, own } = useKitchen();
  const cooking = useCooking();
  const removed = useRemoved();
  const on = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));
  return (
    <header className='no-print'>
      <a href='#main' className='sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-cobalt focus:p-3 focus:text-on'>
        Skip to the page
      </a>
      <div className='page flex min-h-16 items-center justify-between gap-6 border-b-4 border-cobalt md:min-h-20'>
        <Link to='/' className='font-heading text-[1.7rem] leading-none text-cobalt md:text-4xl'>
          {config.name}
        </Link>
        <nav aria-label='Main' className='hidden self-stretch md:flex'>
          {TABS.map((t) => (
            <Link key={t.to} to={t.to} aria-current={on(t.to) ? 'page' : undefined} className='flex items-center px-5 text-xl font-semibold text-ink hover:text-cobalt aria-[current]:bg-cobalt aria-[current]:text-on'>
              {t.label}
            </Link>
          ))}
        </nav>
        <div className='text-right leading-tight'>
          {config.features.accounts ? (
            session ? (
              <Link to='/kitchen' className='inline-flex min-h-11 items-center font-semibold text-cobalt hover:underline'>
                {kitchen?.name || 'Your kitchen'}
              </Link>
            ) : (
              <Link to='/sign-in' className='link inline-flex min-h-11 items-center'>
                Sign in
              </Link>
            )
          ) : null}
        </div>
      </div>
      {cooking && !cooking.finishedAt && path !== '/cook' ? (
        <Link to='/cook' className='page flex min-h-12 items-center justify-between gap-4 bg-tomato py-2 text-lg font-semibold text-on hover:bg-ink'>
          <span className='truncate'>On the stove: {cooking.dishes.map((d) => readRecipe(d.text).title).join(' and ')}</span>
          <span className='shrink-0 underline underline-offset-4'>Back to cooking</span>
        </Link>
      ) : null}
      {removed ? (
        <p role='alert' className='page flex flex-wrap items-center justify-between gap-3 bg-ink py-3 text-on'>
          You’re no longer in that kitchen, so its recipes and plan have left this device.
          <button type='button' onClick={forgetRemoved} className='min-h-11 font-semibold underline underline-offset-4'>
            All right
          </button>
        </p>
      ) : null}
      <div className='page flex flex-wrap justify-between gap-x-6 text-base empty:hidden'>
        {!own && !session && path === '/' ? (
          <p className='hint py-2.5'>
            This is the sample kitchen of a household of 3 in Minneapolis. Change anything. It stays in your browser, no account needed.
          </p>
        ) : null}
        <NetNote />
      </div>
    </header>
  );
}

/** The 4 places, in reach of a thumb. */
export function TabBar() {
  const path = useLocation({ select: (l) => l.pathname });
  return (
    <nav aria-label='Main' className='no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t-4 border-cobalt bg-enamel pb-[env(safe-area-inset-bottom)] md:hidden'>
      {TABS.map((t) => {
        const on = t.to === '/' ? path === '/' : path.startsWith(t.to);
        return (
          <Link key={t.to} to={t.to} aria-current={on ? 'page' : undefined} className={cn('grid min-h-14 place-items-center text-[1.05rem] font-semibold', on ? 'bg-cobalt text-on' : 'text-ink')}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Footer() {
  return (
    <footer className='no-print page mt-20 border-t-4 border-cobalt pt-7 pb-24 md:pb-8'>
      <div className='flex flex-wrap items-end justify-between gap-x-10 gap-y-6'>
        <p className='max-w-xl text-slate'>
          <span className='font-heading text-2xl text-cobalt'>{config.name}</span>
          <br />
          Suggestions come from rules, not AI, and each one says why. Each recipe names its photographer.
        </p>
        <a href='https://layerwise.app' target='_blank' rel='noopener noreferrer' className='block'>
          <img src='https://layerwise.app/powered-by.png' alt='Powered by Layerwise' width={174} height={28} loading='lazy' />
        </a>
      </div>
    </footer>
  );
}

export function Page({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <>
      <Header />
      <main id='main' className={className}>
        {children}
      </main>
      <Footer />
      <TabBar />
      <StartOffer />
    </>
  );
}
