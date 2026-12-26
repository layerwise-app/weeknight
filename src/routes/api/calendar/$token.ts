import { createFileRoute } from '@tanstack/react-router';
import { db } from '~/db';
import { readCalendar } from '~/server/kitchen';

export const Route = createFileRoute('/api/calendar/$token')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const ics = await readCalendar(db, params.token.replace(/\.ics$/, ''));
        if (!ics) return new Response('Not found', { status: 404 });
        return new Response(ics, {
          headers: {
            'content-type': 'text/calendar; charset=utf-8',
            'cache-control': 'private, max-age=300',
            'x-robots-tag': 'noindex'
          }
        });
      }
    }
  }
});
