import { createMiddleware, createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeaders, setResponseStatus } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { db } from '~/db';
import { today } from '~/kitchen/dates';
import { auth } from '~/lib/auth';
import { sendInvitation } from '~/lib/invitation-email';
import { getStorageErrorCode } from '~/lib/storage';
import * as k from '~/server/kitchen';
import { importRecipe, ImportError } from '~/server/import-url';
import { config } from '~/weeknight.config';

type Answer<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

/** Turns errors made for people into answers, and hides every other one. */
async function answer<T>(work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (e) {
    if (e instanceof k.KitchenError) {
      setResponseStatus(e.code === 'not-member' ? 403 : e.code === 'invalid' ? 400 : 409);
      return { ok: false, code: e.code, message: e.message };
    }
    if (e instanceof ImportError) return { ok: false, code: 'import', message: e.message };
    console.error(e);
    setResponseStatus(500);
    return { ok: false, code: 'error', message: 'Something went wrong on our side. Nothing was lost. Try again.' };
  }
}

/** Another site can't use a signed-in browser to call these. */
const sameSite = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const request = getRequest();
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin && new URL(origin).host !== new URL(request.url).host && new URL(origin).host !== request.headers.get('host')) {
    setResponseStatus(403);
    throw new Error('This request came from another site.');
  }
  return next();
});

const signedIn = createMiddleware({ type: 'function' })
  .middleware([sameSite])
  .server(async ({ next }) => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() });
    if (!session) {
      setResponseStatus(401);
      throw new Error('Unauthorized');
    }
    return next({ context: { user: { id: session.user.id, name: session.user.name, email: session.user.email, verified: session.user.emailVerified } } });
  });

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

/** The visitor's day, as well as the server can tell. The browser corrects it. */
export const getToday = createServerFn({ method: 'GET' }).handler(async () => {
  const cf = (getRequest() as Request & { cf?: { timezone?: string } }).cf;
  return today(new Date(), cf?.timezone);
});

export const listKitchensFn = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .handler(({ context }) => k.listKitchens(db, context.user.id));

export const createKitchenFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { name: string }) => ({ name: text(d?.name, 80) }))
  .handler(({ data, context }) => answer(() => k.createKitchen(db, context.user, data.name)));

export const renameKitchenFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string; name: string }) => ({ kitchenId: text(d?.kitchenId), name: text(d?.name, 80) }))
  .handler(({ data, context }) => answer(() => k.renameKitchen(db, context.user.id, data.kitchenId, data.name)));

export const syncFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string; cursor: number; changes: string; adopt?: boolean }) => ({ kitchenId: text(d?.kitchenId), cursor: Number(d?.cursor), changes: String(d?.changes ?? '[]'), adopt: d?.adopt === true }))
  .handler(({ data, context }) =>
    answer(async () => {
      let changes: unknown[];
      try {
        changes = JSON.parse(data.changes);
      } catch {
        throw new k.KitchenError('invalid', 'Those changes can’t be read.');
      }
      return JSON.stringify(await k.sync(db, context.user, { ...data, changes }));
    })
  );

export const kitchenDetailsFn = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string }) => ({ kitchenId: text(d?.kitchenId) }))
  .handler(({ data, context }) => answer(() => k.kitchenDetails(db, context.user.id, data.kitchenId)));

export const inviteFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string; email?: string }) => ({ kitchenId: text(d?.kitchenId), email: text(d?.email, 254).trim() || null }))
  .handler(({ data, context }) =>
    answer(async () => {
      if (data.email && !context.user.verified) throw new k.KitchenError('invalid', 'Confirm your own email address first. Until then, copy the link and send it yourself.');
      const i = await k.createInvitation(db, context.user.id, data.kitchenId, data.email);
      const link = `${new URL(getRequest().url).origin}/join/${i.token}`;
      const sent = data.email ? await sendInvitation({ to: data.email, from: context.user.name, kitchen: i.kitchen, link, expiresAt: i.expiresAt }) : null;
      return { link, sent };
    })
  );

export const cancelInvitationFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string; id: string }) => ({ kitchenId: text(d?.kitchenId), id: text(d?.id) }))
  .handler(({ data, context }) => answer(() => k.cancelInvitation(db, context.user.id, data.kitchenId, data.id)));

export const readInvitationFn = createServerFn({ method: 'GET' })
  .validator((d: { token: string }) => ({ token: text(d?.token) }))
  .handler(({ data }) =>
    answer(async () => {
      const i = await k.readInvitation(db, data.token);
      return { kitchen: i.kitchen, from: i.from };
    })
  );

export const acceptInvitationFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { token: string }) => ({ token: text(d?.token) }))
  .handler(({ data, context }) => answer(() => k.acceptInvitation(db, context.user.id, data.token)));

export const removeMemberFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string; memberId: string }) => ({ kitchenId: text(d?.kitchenId), memberId: text(d?.memberId) }))
  .handler(({ data, context }) => answer(() => k.removeMember(db, context.user.id, data.kitchenId, data.memberId)));

export const newCalendarFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string }) => ({ kitchenId: text(d?.kitchenId) }))
  .handler(({ data, context }) => answer(() => k.newCalendarAddress(db, context.user.id, data.kitchenId)));

export const shareFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: { kitchenId: string; recipeId: string; on: boolean }) => ({ kitchenId: text(d?.kitchenId), recipeId: text(d?.recipeId), on: d?.on === true }))
  .handler(({ data, context }) => answer(() => k.setShared(db, context.user.id, data.kitchenId, data.recipeId, data.on)));

export const readSharedFn = createServerFn({ method: 'GET' })
  .validator((d: { token: string }) => ({ token: text(d?.token) }))
  .handler(({ data }) => k.readShared(db, data.token));

/** Open to everyone, so it's counted per visitor and in total. */
export const importUrlFn = createServerFn({ method: 'POST' })
  .middleware([sameSite])
  .validator((d: { url: string }) => ({ url: text(d?.url, 2000) }))
  .handler(({ data }) =>
    answer(async () => {
      const ip = getRequest().headers.get('cf-connecting-ip') ?? 'local';
      const day = new Date().toISOString().slice(0, 10);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day}:${ip}:${env.BETTER_AUTH_SECRET ?? ''}`));
      const visitor = [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const { importsPerDay, importsPerDayPerVisitor } = config.limits;
      if (!(await k.countToday(db, `import:${visitor}`, importsPerDayPerVisitor)) || !(await k.countToday(db, 'import', importsPerDay)))
        throw new ImportError('That’s enough importing for today. Paste the recipe as text instead.');
      return importRecipe(data.url);
    })
  );

const isImage = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
    ? 'image/jpeg'
    : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      ? 'image/png'
      : String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP'
        ? 'image/webp'
        : null;

export const uploadPhotoFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((d: FormData) => {
    if (!(d instanceof FormData)) throw new Error('Choose a photo.');
    const file = d.get('file');
    if (!(file instanceof File)) throw new Error('Choose a photo.');
    return { file, kitchenId: text(d.get('kitchenId')) };
  })
  .handler(({ data, context }) =>
    answer(async () => {
      await k.requireMember(db, context.user.id, data.kitchenId);
      if (data.file.size > config.limits.photoBytes) throw new k.KitchenError('invalid', 'That photo is larger than 10 MB.');
      const body = await data.file.arrayBuffer();
      const contentType = isImage(new Uint8Array(body.slice(0, 16)));
      if (!contentType) throw new k.KitchenError('invalid', 'Use a JPEG, PNG, or WebP photo.');
      const id = crypto.randomUUID();
      const storageKey = `photos/${data.kitchenId}/${id}`;
      try {
        await env.STORAGE.put(storageKey, body, { contentType });
      } catch (e) {
        const code = getStorageErrorCode(e);
        if (code === 'StorageQuotaExceeded') throw new k.KitchenError('limit', 'Photo storage is full. The recipe is saved without the photo.');
        if (code === 'FileTooLarge') throw new k.KitchenError('invalid', 'That photo is too large.');
        throw e;
      }
      await k.addPhoto(db, context.user.id, data.kitchenId, { id, storageKey, contentType, size: body.byteLength });
      return { photo: `stored:${id}` };
    })
  );
