/// <reference types="vite/client" />
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import type * as React from 'react';
import { setServerDay } from '~/client/store';
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary';
import { NotFound } from '~/components/NotFound';
import { TimerKeeper } from '~/components/kitchen-timers';
import { KitchenSync } from '~/components/shell';
import { Toaster } from '~/components/ui/sonner';
import { getToday } from '~/lib/kitchen.functions';
import { today } from '~/kitchen/dates';
import { site } from '~/lib/site';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';
import '~/styles/app.css';

// The design's colors and fonts come from the config file.
const look = Object.fromEntries([
  ...Object.entries(config.colors).map(([k, v]) => [`--wn-${k}`, v]),
  ['--wn-font-body', config.fonts.body],
  ['--wn-font-display', config.fonts.display]
]) as React.CSSProperties;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The sample is planned around the visitor's day, so the first page needs it.
  // Without a signal, the browser's own calendar will do.
  loader: () => getToday().catch(() => today()),
  staleTime: Infinity,
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: config.colors.cobalt },
      ...(site.googleSiteVerification ? [{ name: 'google-site-verification', content: site.googleSiteVerification }] : []),
      ...seo({ title: site.name, description: site.description }).meta
    ],
    links: [
      { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
      { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/site.webmanifest' }
    ]
  }),
  errorComponent: (props) => (
    <RootDocument>
      <DefaultCatchBoundary {...props} />
    </RootDocument>
  ),
  notFoundComponent: () => <NotFound />,
  component: RootComponent
});

function RootComponent() {
  setServerDay(Route.useLoaderData());
  return (
    <RootDocument>
      <KitchenSync />
      <TimerKeeper />
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang='en' style={look} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('weeknight:kitchen'))document.documentElement.classList.add('own')}catch(e){}" }} />
      </head>
      <body>
        {children}
        <Toaster />
        <Scripts />
      </body>
    </html>
  );
}
