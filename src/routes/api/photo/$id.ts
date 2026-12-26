import { createFileRoute } from '@tanstack/react-router';
import { env } from 'cloudflare:workers';
import { db } from '~/db';
import { auth } from '~/lib/auth';
import { findPhoto, findSharedPhoto } from '~/server/kitchen';

// A photo is private to its kitchen. "shared:<token>" opens the photo of a
// recipe that someone shared, for as long as it's shared.
export const Route = createFileRoute('/api/photo/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const shared = /^shared:(.+)$/.exec(params.id)?.[1];
        const session = shared ? null : await auth.api.getSession({ headers: request.headers });
        const photo = shared ? await findSharedPhoto(db, shared) : session ? await findPhoto(db, session.user.id, params.id) : null;
        const file = photo && (await env.STORAGE.get(photo.key));
        if (!file) return new Response('Not found', { status: 404 });
        return new Response(file.body, {
          headers: {
            'content-type': photo.contentType,
            'cache-control': shared ? 'no-store' : 'private, max-age=300',
            'x-content-type-options': 'nosniff',
            'content-security-policy': "default-src 'none'",
            'x-robots-tag': 'noindex'
          }
        });
      }
    }
  }
});
