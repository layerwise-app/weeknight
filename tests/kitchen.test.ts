import { beforeEach, describe, expect, it } from 'vitest';
import * as k from '~/server/kitchen';
import * as schema from '~/db/schema';
import { blank, type Change } from '~/kitchen/records';
import { config } from '~/weeknight.config';
import { testDb } from './helpers/d1';

const SECRET = 'Never tell the in-laws';
const TEXT = `Soup\nServes: 4\nNote: ${SECRET}\n\nIngredients\n1 onion\n2 cups milk\n\nSteps\n[Pot 4 qt, 10 min] Simmer.`;
const recipe = (id: string, text = TEXT, base: number | null = null): Change => ({ kind: 'recipe', id, fields: { ...blank.recipe, text }, base });
const tick = (id: string, done = true): Change => ({ kind: 'item', id, fields: { ...blank.item, name: id, done } });

let t: ReturnType<typeof testDb>;
let ana: k.Who, ben: k.Who, eve: k.Who, home: string;
const sync = (who: k.Who, changes: unknown[] = [], cursor = 0, adopt = false) => k.sync(t.db, who, { kitchenId: home, cursor, changes, adopt });
const rows = (r: k.SyncResult, kind: string) => r.records.filter((x) => x.kind === kind).map((x) => x.row);

beforeEach(async () => {
  t = testDb();
  [ana, ben, eve] = [await t.addUser('Ana'), await t.addUser('Ben'), await t.addUser('Eve')];
  home = (await k.createKitchen(t.db, ana, 'Home')).id;
  const { token } = await k.createInvitation(t.db, ana.id, home, null);
  await k.acceptInvitation(t.db, ben.id, token);
});

describe('2 people at once', () => {
  it('ticking different items never undoes the other', async () => {
    const start = await sync(ana, [tick('milk', false), tick('eggs', false)]);
    await Promise.all([
      sync(ana, [{ kind: 'item', id: 'milk', fields: { done: true } }], start.cursor),
      sync(ben, [{ kind: 'item', id: 'eggs', fields: { done: true } }], start.cursor)
    ]);
    const now = rows(await sync(ana), 'item');
    expect(now.map((r) => [r.id, r.done])).toEqual([['milk', true], ['eggs', true]]);
  });
  it('changing 2 fields of 1 item keeps both', async () => {
    const { cursor } = await sync(ana, [tick('milk', false)]);
    await sync(ana, [{ kind: 'item', id: 'milk', fields: { done: true } }], cursor);
    await sync(ben, [{ kind: 'item', id: 'milk', fields: { aisle: 'dairy' } }], cursor);
    expect(rows(await sync(ben), 'item')[0]).toMatchObject({ done: true, aisle: 'dairy' });
  });
  it('editing the same recipe keeps both versions', async () => {
    const { cursor } = await sync(ana, [recipe('soup')]);
    const base = cursor;
    const a = await sync(ana, [{ kind: 'recipe', id: 'soup', fields: { text: 'Ana’s soup' }, base }], cursor);
    const b = await sync(ben, [{ kind: 'recipe', id: 'soup', fields: { text: 'Ben’s soup' }, base }], cursor);
    expect(a.versions).toEqual([]);
    expect(b.versions).toMatchObject([{ of: 'soup' }]);
    const all = rows(await sync(ana), 'recipe');
    expect(all.map((r) => [r.text, r.versionOf, r.versionBy])).toEqual([['Ana’s soup', null, null], ['Ben’s soup', 'soup', 'Ben']]);
  });
  it('the same edit twice, or an edit of the newest text, makes no version', async () => {
    const { cursor } = await sync(ana, [recipe('soup')]);
    const next = await sync(ana, [{ kind: 'recipe', id: 'soup', fields: { text: 'Better soup' }, base: cursor }], cursor);
    expect((await sync(ben, [{ kind: 'recipe', id: 'soup', fields: { text: 'Better soup' }, base: cursor }], cursor)).versions).toEqual([]);
    expect((await sync(ben, [{ kind: 'recipe', id: 'soup', fields: { text: 'Best soup' }, base: next.cursor }], next.cursor)).versions).toEqual([]);
    expect(rows(await sync(ana), 'recipe')).toHaveLength(1);
  });
  it('asks only for changes since the cursor', async () => {
    const first = await sync(ana, [tick('milk'), recipe('soup')]);
    expect((await sync(ben, [], first.cursor)).records).toEqual([]);
    await sync(ana, [tick('eggs')], first.cursor);
    expect((await sync(ben, [], first.cursor)).records.map((r) => r.row.id)).toEqual(['eggs']);
  });
  it('refuses fields and values that don’t belong', async () => {
    for (const bad of [
      { kind: 'recipe', id: 'x', fields: { shareToken: 'mine' } },
      { kind: 'item', id: 'x', fields: { kitchenId: 'other' } },
      { kind: 'user', id: 'x', fields: {} },
      { kind: 'plan', id: 'x', fields: { date: 'tomorrow' } },
      { kind: 'item', id: 'x', fields: { constructor: 'x' } }
    ])
      await expect(sync(ana, [bad])).rejects.toThrow(k.KitchenError);
  });
});

/** Every function that takes a person and a kitchen. A new one must be added here. */
const calls: Record<string, (who: k.Who) => Promise<unknown>> = {
  requireMember: (w) => k.requireMember(t.db, w.id, home),
  renameKitchen: (w) => k.renameKitchen(t.db, w.id, home, 'Mine now'),
  sync: (w) => sync(w),
  'sync with changes': (w) => sync(w, [recipe('soup', 'Hacked')]),
  'sync adopting': (w) => sync(w, [recipe('new')], 0, true),
  kitchenDetails: (w) => k.kitchenDetails(t.db, w.id, home),
  createInvitation: (w) => k.createInvitation(t.db, w.id, home, null),
  cancelInvitation: (w) => k.cancelInvitation(t.db, w.id, home, 'any'),
  removeMember: (w) => k.removeMember(t.db, w.id, home, ben.id),
  'removeMember self': (w) => k.removeMember(t.db, w.id, home, w.id),
  newCalendarAddress: (w) => k.newCalendarAddress(t.db, w.id, home),
  setShared: (w) => k.setShared(t.db, w.id, home, 'soup', true),
  addPhoto: (w) => k.addPhoto(t.db, w.id, home, { id: 'p', storageKey: 'k', contentType: 'image/webp', size: 1 })
};
const people = ['createKitchen', 'listKitchens', 'acceptInvitation', 'findPhoto'];
const links = ['readInvitation', 'readShared', 'findSharedPhoto', 'readCalendar', 'randomToken', 'countToday', 'countEmail'];

describe('outside the kitchen', () => {
  it('covers every function there is', () => {
    const known = new Set([...Object.keys(calls).map((c) => c.split(' ')[0]), ...people, ...links]);
    expect(Object.keys(k).filter((n) => typeof k[n as keyof typeof k] === 'function' && n !== 'KitchenError').filter((n) => !known.has(n))).toEqual([]);
  });
  it('learns nothing, and can’t tell a real kitchen from a made-up one', async () => {
    await sync(ana, [recipe('soup')]);
    for (const [name, call] of Object.entries(calls)) {
      const real = await call(eve).then(() => null, (e: Error) => e);
      expect(real, name).toBeInstanceOf(k.KitchenError);
      const was = home;
      home = 'nope';
      const fake = await call(eve).then(() => null, (e: Error) => e);
      home = was;
      expect(real!.message, name).toBe(fake!.message);
      expect(real!.message, name).not.toMatch(/Home|Ana|Ben|soup/i);
    }
    expect(await k.listKitchens(t.db, eve.id)).toEqual([]);
    expect(rows(await sync(ana), 'recipe')).toMatchObject([{ text: TEXT }]);
  });
  it('can’t open photos, calendars, or shares by guessing', async () => {
    await k.addPhoto(t.db, ana.id, home, { id: 'p1', storageKey: 'photos/p1', contentType: 'image/webp', size: 9 });
    expect(await k.findPhoto(t.db, eve.id, 'p1')).toBeNull();
    expect(await k.findPhoto(t.db, ben.id, 'p1')).toMatchObject({ key: 'photos/p1' });
    for (const guess of ['', 'soup', home, null, undefined, {}, '%', 'a'.repeat(22)]) {
      expect(await k.readShared(t.db, guess)).toBeNull();
      expect(await k.readCalendar(t.db, guess)).toBeNull();
      expect(await k.findSharedPhoto(t.db, guess)).toBeNull();
      await expect(k.readInvitation(t.db, guess)).rejects.toThrow(/doesn’t work anymore/);
    }
  });
  it('members can’t do what only the owner may', async () => {
    for (const name of ['renameKitchen', 'createInvitation', 'cancelInvitation']) await expect(calls[name]!(ben), name).rejects.toMatchObject({ code: 'not-owner' });
    await expect(k.removeMember(t.db, ben.id, home, ana.id)).rejects.toMatchObject({ code: 'not-owner' });
    expect((await k.kitchenDetails(t.db, ben.id, home)).invitations).toEqual([]);
  });
});

describe('a removed member', () => {
  it('loses access on the very next request', async () => {
    await sync(ana, [recipe('soup')]);
    expect((await sync(ben)).records).toHaveLength(1);
    const before = (await k.kitchenDetails(t.db, ben.id, home)).calendarToken;
    await k.removeMember(t.db, ana.id, home, ben.id);
    for (const [name, call] of Object.entries(calls)) if (name !== 'removeMember') await expect(call(ben), name).rejects.toMatchObject({ code: 'not-member' });
    expect(await k.readCalendar(t.db, before)).toBeNull();
    expect(await k.listKitchens(t.db, ben.id)).toEqual([]);
  });
  it('the owner can’t be removed', async () => {
    await expect(k.removeMember(t.db, ana.id, home, ana.id)).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('invitations', () => {
  it('work once', async () => {
    const { token } = await k.createInvitation(t.db, ana.id, home, null);
    const cat = await t.addUser('Cat');
    const both = await Promise.allSettled([k.acceptInvitation(t.db, eve.id, token), k.acceptInvitation(t.db, cat.id, token)]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await k.kitchenDetails(t.db, ana.id, home)).members).toHaveLength(3);
  });
  it('expire after 7 days', async () => {
    const { token, expiresAt } = await k.createInvitation(t.db, ana.id, home, null);
    expect(Math.round((expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(7);
    await t.db.update(schema.invitation).set({ expiresAt: new Date(Date.now() - 1000) });
    await expect(k.acceptInvitation(t.db, eve.id, token)).rejects.toMatchObject({ code: 'link' });
  });
  it('stop at 6 people without using up the link', async () => {
    const extra = [];
    for (const n of ['P3', 'P4', 'P5', 'P6', 'P7']) extra.push({ u: await t.addUser(n), i: await k.createInvitation(t.db, ana.id, home, null) });
    for (const { u, i } of extra.slice(0, 4)) await k.acceptInvitation(t.db, u.id, i.token);
    await expect(k.acceptInvitation(t.db, extra[4]!.u.id, extra[4]!.i.token)).rejects.toMatchObject({ code: 'full' });
    await k.removeMember(t.db, ana.id, home, extra[0]!.u.id);
    await k.acceptInvitation(t.db, extra[4]!.u.id, extra[4]!.i.token);
  });
  it('keep only a hash, and cancel for good', async () => {
    const { token, id } = await k.createInvitation(t.db, ana.id, home, 'cat@example.com');
    expect(JSON.stringify(await t.db.select().from(schema.invitation))).not.toContain(token);
    await k.cancelInvitation(t.db, ana.id, home, id);
    await expect(k.acceptInvitation(t.db, eve.id, token)).rejects.toMatchObject({ code: 'link' });
  });
});

describe('a shared page', () => {
  it('shows the recipe and nothing private', async () => {
    await sync(ana, [
      recipe('soup'),
      { kind: 'log', id: 'n', fields: { ...blank.log, recipeId: 'soup', who: 'Theo', text: 'Too salty', stars: 2 } },
      { kind: 'plan', id: '2026-05-14:dinner', fields: { ...blank.plan, date: '2026-05-14', recipeIds: ['soup'] } }
    ]);
    const { shareToken } = await k.setShared(t.db, ben.id, home, 'soup', true);
    expect(Buffer.from(shareToken!, 'base64url')).toHaveLength(16); // 128 bits
    const page = await k.readShared(t.db, shareToken);
    expect(page).toMatchObject({ title: 'Soup', servings: 4, ingredients: ['1 onion', '2 cups milk'], steps: ['[Pot 4 qt, 10 min] Simmer.'] });
    const all = JSON.stringify(page);
    for (const secret of [SECRET, 'Theo', 'salty', 'Home', 'Ana', home, '2026-05-14', 'example.com']) expect(all).not.toContain(secret);
  });
  it('stops working when it’s turned off or the recipe is deleted', async () => {
    await sync(ana, [recipe('soup')]);
    const one = (await k.setShared(t.db, ana.id, home, 'soup', true)).shareToken;
    await k.setShared(t.db, ana.id, home, 'soup', false);
    expect(await k.readShared(t.db, one)).toBeNull();
    const two = (await k.setShared(t.db, ana.id, home, 'soup', true)).shareToken;
    expect(two).not.toBe(one);
    await sync(ana, [{ kind: 'recipe', id: 'soup', fields: { deleted: true } }]);
    expect(await k.readShared(t.db, two)).toBeNull();
  });
});

it('puts the week in a calendar without notes', async () => {
  await sync(ana, [recipe('soup'), { kind: 'plan', id: '2099-05-14:dinner', fields: { ...blank.plan, date: '2099-05-14', recipeIds: ['soup'], readyAt: '19:00' } }]);
  const { calendarToken } = await k.kitchenDetails(t.db, ana.id, home);
  const ics = await k.readCalendar(t.db, calendarToken);
  expect(ics).toContain('DTSTART:20990514T190000');
  expect(ics).toContain('SUMMARY:Soup');
  expect(ics).not.toContain(SECRET);
});

it('sends at most 100 emails a day, all kinds together', async () => {
  const sent = [];
  for (let i = 0; i < 105; i++) sent.push(await k.countEmail(t.db));
  expect(sent.filter(Boolean)).toHaveLength(config.limits.emailsPerDay);
  expect(await k.countToday(t.db, 'email', 100, new Date(Date.now() + 86_400_000))).toBe(true);
});
