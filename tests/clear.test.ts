import { beforeEach, describe, expect, it } from 'vitest';
import { bringBack, clearChanges, ownCount, ownIn, remember, type ClearMode } from '~/kitchen/clear';
import { carryOver, change, emptyState, merge, sampleState, startSending, type LocalState } from '~/kitchen/local';
import { live, type Change } from '~/kitchen/records';
import { addDays } from '~/kitchen/dates';
import * as k from '~/server/kitchen';
import { testDb } from './helpers/d1';

const DAY = '2026-05-14';
const clear = (s: LocalState, mode: ClearMode, keepOwn = true, hint = s.day) => change(s, clearChanges(s.tables, mode, keepOwn, hint));
const left = (s: LocalState) => ({ recipes: live(s.tables.recipe).length, plans: live(s.tables.plan).length, logs: live(s.tables.log).length, people: s.tables.store.main!.people });
const edits: Change[] = [
  { kind: 'recipe', id: 'mine', fields: { text: 'My own soup\n\nIngredients\n1 onion', createdAt: 5 } },
  { kind: 'recipe', id: 'lasagna', fields: { text: 'Lasagna, my way' } },
  { kind: 'plan', id: '2026-05-20:dinner', fields: { date: '2026-05-20', recipeIds: ['mine', 'carrot-soup'] } },
  { kind: 'plan', id: '2026-05-11:dinner', fields: { status: 'skipped' } },
  { kind: 'log', id: 'n1', fields: { recipeId: 'fish-cakes', text: 'More salt', date: DAY } },
  { kind: 'item', id: 'i1', fields: { name: 'paper towels', manual: true } },
  { kind: 'item', id: 'need:lemon', fields: { name: 'lemon', done: true, dates: ['2026-05-19'] } },
  { kind: 'store', id: 'main', fields: { people: ['Dana', 'Theo', 'Ro', 'Ana'] } }
];

describe('clearing the sample', () => {
  it('finds nothing of yours in an untouched sample, on any day and any device', () => {
    for (let i = 0; i < 7; i++) {
      const s = sampleState(addDays(DAY, i));
      for (const hint of [s.day, addDays(s.day, 40)]) for (const mode of ['empty', 'recipes'] as const) expect(ownCount(ownIn(s.tables, mode, hint)), `${s.day} ${hint}`).toBe(0);
    }
  });
  it('empties the kitchen, and keeps the store and the pantry', () => {
    const s = clear(sampleState(DAY), 'empty');
    expect(left(s)).toEqual({ recipes: 0, plans: 0, logs: 0, people: [] });
    expect(live(s.tables.pantry).length).toBeGreaterThan(5);
  });
  it('keeps the recipes, without a word about the household', () => {
    const s = clear(sampleState(DAY), 'recipes');
    expect(left(s)).toEqual({ recipes: 28, plans: 0, logs: 0, people: [] });
    for (const r of live(s.tables.recipe)) expect(r.text).not.toMatch(/\b(Dana|Theo|Ro)\b/);
    // Without the notes they're still the sample's, so they can go later without a question.
    expect(ownCount(ownIn(s.tables, 'empty', DAY))).toBe(0);
    expect(left(clear(s, 'empty')).recipes).toBe(0);
  });
  it('names what someone added or changed', () => {
    const s = change(sampleState(DAY), edits);
    expect(ownIn(s.tables, 'empty', DAY)).toEqual({ recipes: ['Lasagna, my way', 'My own soup'], dinners: ['2026-05-11', '2026-05-20'], notes: 1, ratings: 0, items: ['paper towels'], people: ['Ana'] });
    expect(ownIn(s.tables, 'recipes', addDays(DAY, 9))).toMatchObject({ recipes: [], items: [], dinners: ['2026-05-11', '2026-05-20'] });
  });
  it('keeps it when asked, with the recipes it needs', () => {
    const s = clear(change(sampleState(DAY), edits), 'empty');
    expect(live(s.tables.plan).map((p) => p.date).sort()).toEqual(['2026-05-11', '2026-05-20']);
    expect(live(s.tables.recipe).map((r) => r.id).sort()).toEqual(['carrot-soup', 'fish-cakes', 'lasagna', 'mine', ...s.tables.plan['2026-05-11:dinner']!.recipeIds].sort());
    expect(live(s.tables.log).map((l) => l.id)).toEqual(['n1']);
    expect(live(s.tables.item).map((i) => i.id)).toEqual(['i1']);
    expect(s.tables.store.main!.people).toEqual(['Ana']);
  });
  it('clears all of it only when told to', () => {
    const s = clear(change(sampleState(DAY), edits), 'empty', false);
    expect(left(s)).toEqual({ recipes: 0, plans: 0, logs: 0, people: [] });
    expect(live(s.tables.item)).toEqual([]);
  });
});

describe('bringing it back', () => {
  it.each(['empty', 'recipes'] as const)('undoes "%s" to the letter', (mode) => {
    const before = change(sampleState(DAY), edits);
    const changes = clearChanges(before.tables, mode, false, DAY);
    const cleared = JSON.parse(JSON.stringify(remember(before.tables, changes, DAY)));
    const after = change(before, changes);
    const back = change(after, bringBack(after.tables, cleared));
    for (const kind of ['recipe', 'plan', 'log', 'item', 'store'] as const) expect(live(back.tables[kind] as never)).toEqual(live(before.tables[kind] as never));
  });
  it('leaves what was added since', () => {
    const s = sampleState(DAY);
    const changes = clearChanges(s.tables, 'empty', true, DAY);
    const cleared = remember(s.tables, changes, DAY);
    const used = change(change(s, changes), [
      { kind: 'plan', id: '2026-05-17:dinner', fields: { date: '2026-05-17', kind: 'takeout', recipeIds: [], label: 'Pizza', deleted: false } },
      { kind: 'store', id: 'main', fields: { people: ['Ana'] } }
    ]);
    const back = change(used, bringBack(used.tables, cleared));
    expect(back.tables.plan['2026-05-17:dinner']).toMatchObject({ kind: 'takeout', label: 'Pizza' });
    expect(back.tables.store.main!.people).toEqual(['Dana', 'Theo', 'Ro', 'Ana']);
    expect(left(back)).toMatchObject({ recipes: 28 });
  });
});

describe('in an account', () => {
  let t: ReturnType<typeof testDb>;
  let ana: k.Who;
  beforeEach(async () => {
    t = testDb();
    ana = await t.addUser('Ana');
  });
  it('reaches the other devices, and so does the undo', async () => {
    const { id } = await k.createKitchen(t.db, ana, 'Home');
    await k.sync(t.db, ana, { kitchenId: id, cursor: 0, changes: carryOver(sampleState(DAY), true).add, adopt: true });
    const open = async (day: string) => merge(emptyState(day, { id, name: '', role: 'owner' }), await k.sync(t.db, ana, { kitchenId: id, cursor: 0, changes: [] }));
    const push = async (s: LocalState) => {
      const sending = startSending(s, 400);
      return merge(sending, await k.sync(t.db, ana, { kitchenId: id, cursor: s.cursor, changes: sending.sending }));
    };
    // Cleared 3 days later, on a phone that never saw the sample being made.
    const late = addDays(DAY, 3);
    for (const mode of ['recipes', 'empty'] as const) {
      const phone = await open(late);
      expect(ownCount(ownIn(phone.tables, mode, late))).toBe(0);
      const changes = clearChanges(phone.tables, mode, true, late);
      const cleared = remember(phone.tables, changes, late);
      const done = await push(change(phone, changes));
      expect(left(await open(late))).toEqual({ recipes: mode === 'empty' ? 0 : 28, plans: 0, logs: 0, people: [] });
      await push(change(done, bringBack(done.tables, cleared)));
      const again = await open(late);
      expect(left(again)).toEqual(left(phone));
      expect(live(again.tables.recipe).map((r) => r.text).sort()).toEqual(live(phone.tables.recipe).map((r) => r.text).sort());
    }
  });
});
