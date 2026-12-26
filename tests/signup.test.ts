import { beforeEach, describe, expect, it } from 'vitest';
import { carryOver, change, emptyState, exportTables, failedSending, importBackup, merge, readState, sampleState, startSending, type LocalState } from '~/kitchen/local';
import { live, type Change } from '~/kitchen/records';
import * as k from '~/server/kitchen';
import { testDb } from './helpers/d1';

const DAY = '2026-05-14';
let t: ReturnType<typeof testDb>;
let ana: k.Who;
beforeEach(async () => {
  t = testDb();
  ana = await t.addUser('Ana');
});

/** What the browser does, with a real server behind it. */
async function push(s: LocalState, who = ana): Promise<LocalState> {
  s = startSending(s, 400);
  return merge(s, await k.sync(t.db, who, { kitchenId: s.kitchen!.id, cursor: s.cursor, changes: s.sending }));
}
async function signUp(s: LocalState, fresh: boolean, kitchenId: string): Promise<LocalState> {
  const { add, recipes } = carryOver(s, fresh);
  for (let i = 0; i < add.length; i += 400) await k.sync(t.db, ana, { kitchenId, cursor: 0, changes: add.slice(i, i + 400), adopt: true });
  for (let i = 0; i < recipes.length; i += 400) await k.sync(t.db, ana, { kitchenId, cursor: 0, changes: recipes.slice(i, i + 400) });
  let next = emptyState(DAY, { id: kitchenId, name: '', role: 'owner' });
  for (let more = true; more; ) {
    const r = await k.sync(t.db, ana, { kitchenId, cursor: next.cursor, changes: [] });
    next = merge(next, r);
    more = r.more;
  }
  return next;
}
const edits: Change[] = [
  { kind: 'recipe', id: 'mine', fields: { text: 'My own soup\n\nIngredients\n1 onion', createdAt: 5 } },
  { kind: 'recipe', id: 'lasagna', fields: { text: 'Lasagna, my way' } },
  { kind: 'item', id: 'need:lemon', fields: { name: 'lemon', done: true, dates: [DAY] } },
  { kind: 'plan', id: '2026-05-16:dinner', fields: { date: '2026-05-16', recipeIds: ['mine'] } },
  { kind: 'log', id: 'n1', fields: { recipeId: 'mine', text: 'More salt', date: DAY } }
];
const visible = (s: LocalState) => Object.fromEntries(Object.entries(s.tables).map(([kind, table]) => [kind, live(table as never).map((r: { id: string }) => r.id).sort()]));

describe('signing up', () => {
  it('keeps everything that was in the browser', async () => {
    const before = change(sampleState(DAY), edits);
    const { id } = await k.createKitchen(t.db, ana, 'Home');
    const after = await signUp(before, true, id);
    expect(visible(after)).toEqual(visible(before));
    for (const kind of ['recipe', 'plan', 'item', 'log', 'pantry', 'store'] as const)
      for (const r of live(before.tables[kind] as Record<string, { id: string; deleted?: boolean }>)) expect(after.tables[kind][r.id]).toMatchObject({ ...r, deleted: false });
  });

  it('signing in to a kitchen that exists adds what’s new and overwrites nothing', async () => {
    const { id } = await k.createKitchen(t.db, ana, 'Home');
    let phone = await signUp(sampleState(DAY), true, id);
    phone = await push(change(phone, [{ kind: 'recipe', id: 'lasagna', fields: { text: 'Lasagna from the phone' } }, { kind: 'plan', id: '2026-05-16:dinner', fields: { date: '2026-05-16', recipeIds: ['butter-chicken'] } }]));
    const laptop = await signUp(change(sampleState(DAY), edits), false, id);
    expect(laptop.tables.recipe.mine!.text).toContain('My own soup');
    expect(laptop.tables.recipe.lasagna!.text).toBe('Lasagna from the phone');
    expect(live(laptop.tables.recipe).find((r) => r.versionOf === 'lasagna')!.text).toBe('Lasagna, my way');
    expect(laptop.tables.plan['2026-05-16:dinner']!.recipeIds).toEqual(['butter-chicken']);
    expect(laptop.tables.log.n1!.text).toBe('More salt');
  });

  it('an untouched sample adds nothing to a kitchen that exists', () => {
    expect(carryOver(sampleState(DAY), false)).toEqual({ add: [], recipes: [] });
  });
});

describe('without a signal', () => {
  it('keeps ticks made offline, through a reload, and sends them later', async () => {
    const { id } = await k.createKitchen(t.db, ana, 'Home');
    const ben = await t.addUser('Ben');
    await k.acceptInvitation(t.db, ben.id, (await k.createInvitation(t.db, ana.id, id, null)).token);
    let a = await signUp(sampleState(DAY), true, id);
    let b = merge(emptyState(DAY, a.kitchen), await k.sync(t.db, ben, { kitchenId: id, cursor: 0, changes: [] }));
    // Ana is in the store without a signal; the request fails halfway.
    a = change(a, [{ kind: 'item', id: 'need:lemon', fields: { name: 'lemon', done: true, dates: [DAY] } }]);
    a = startSending(a, 400);
    a = readState(JSON.stringify(a))!;
    expect(a.pending).toHaveLength(1);
    a = change(a, [{ kind: 'item', id: 'need:milk', fields: { name: 'milk', done: true, dates: [DAY] } }]);
    a = failedSending(startSending(a, 400));
    // Meanwhile Ben ticks something else at home.
    b = await push(change(b, [{ kind: 'item', id: 'need:egg', fields: { name: 'egg', done: true, dates: [DAY] } }]), ben);
    a = await push(a);
    b = await push(b, ben);
    for (const s of [a, b]) expect(live(s.tables.item).filter((i) => i.done).map((i) => i.id).sort()).toEqual(['need:egg', 'need:lemon', 'need:milk']);
    expect(a.pending).toEqual([]);
  });

  it('shows both versions to both people after 2 edits of 1 recipe', async () => {
    const { id } = await k.createKitchen(t.db, ana, 'Home');
    let a = await signUp(sampleState(DAY), true, id);
    let b = structuredClone(a);
    a = await push(change(a, [{ kind: 'recipe', id: 'lasagna', fields: { text: 'Version A' } }]));
    b = await push(change(b, [{ kind: 'recipe', id: 'lasagna', fields: { text: 'Version B' } }]));
    a = await push(a);
    for (const s of [a, b]) {
      expect(s.tables.recipe.lasagna!.text).toBe('Version A');
      expect(live(s.tables.recipe).filter((r) => r.versionOf === 'lasagna').map((r) => r.text)).toEqual(['Version B']);
    }
  });
});

describe('1 file with everything', () => {
  it('goes out and comes back the same', () => {
    const s = change(sampleState(DAY), edits);
    const file = JSON.stringify({ app: 'weeknight', version: 1, exportedAt: '', tables: exportTables(s.tables), photos: {} });
    const { changes, skipped } = importBackup(file);
    expect(skipped).toBe(0);
    const back = change(emptyState(DAY, null), changes);
    expect(visible(back)).toEqual(visible(s));
    expect(file).not.toContain('shareToken');
  });
  it('refuses other files, and counts what doesn’t fit', () => {
    expect(() => importBackup('hello')).toThrow(/isn’t a Weeknight backup/);
    expect(() => importBackup('{"a":1}')).toThrow(/isn’t a Weeknight backup/);
    expect(importBackup('{"app":"weeknight","tables":{"item":[{"id":"x","name":5}]},"photos":{"a":"javascript:1"}}')).toMatchObject({ changes: [], skipped: 1, photos: {} });
  });
});
