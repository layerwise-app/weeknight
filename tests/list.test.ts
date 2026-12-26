import { describe, expect, it } from 'vitest';
import { addDays, weekday, weekStart } from '~/kitchen/dates';
import { goneId, openOn, openPieces, pieceText, suggest } from '~/kitchen/plan';
import { live, type ItemRecord, type PantryRecord } from '~/kitchen/records';
import { sampleTables } from '~/kitchen/sample';
import { scaleAdvice, scalePot, stepMinutes } from '~/kitchen/scale';
import { buildList, byAisle, fridgeLine, needLine } from '~/kitchen/shopping';
import { plan, quick, sampleBook } from './helpers/book';

const pantry: PantryRecord[] = [{ id: 'olive oil', name: 'olive oil', always: true }];
const listOf = (dinners: [string, string[]][], items: ItemRecord[] = []) => {
  const book = new Map(dinners.map(([d, ing]) => [d, quick(d, ing)]));
  return buildList({ plans: dinners.map(([d]) => plan(d, [d])), book, servings: 4, pantry, items });
};
const D = (n: number) => addDays('2026-05-11', n);

describe('adding up the list', () => {
  it('adds 1 herb from 3 dinners into 1 bunch', () => {
    const [p, ...rest] = listOf([[D(0), ['1/4 cup parsley']], [D(1), ['2 tbsp chopped parsley']], [D(3), ['10 sprigs parsley']]]);
    expect(rest).toEqual([]);
    expect(needLine(p!)).toBe('1 bunch parsley, for 3 dinners');
  });
  it('adds across cups, spoons, grams, and ounces', () => {
    const [p] = listOf([[D(0), ['1 cup grated parmesan']], [D(1), ['3 oz parmesan']], [D(2), ['50 g parmesan']]]);
    expect(p!.buy).toBe('2 pieces');
    expect(p!.uses).toBe('230 g');
  });
  it('rounds up to what a store sells', () => {
    const buys = Object.fromEntries(
      listOf([[D(0), ['2 cups chicken broth', '1 lb ground beef', '3 eggs', '5 tbsp butter', '1 (15 oz) can black beans', '4 cloves garlic', '1/2 onion']], [D(1), ['3 cups chicken broth', '1/3 lb ground beef', '10 eggs', '5 tbsp butter', '2 cans black beans', '6 cloves garlic', '1 1/2 onions']]]).map((n) => [n.name, n.buy])
    );
    expect(buys).toMatchObject({ 'chicken broth': '2 cartons', 'ground beef': '1½ lb (680 g)', eggs: '2 cartons', butter: '2 sticks', 'black beans': '3 cans', garlic: '1 head', onions: '2' });
  });
  it('doubles for twice the people', () => {
    const book = new Map([['a', quick('a', ['2 carrots', '1 cup sour cream'])]]);
    const l = buildList({ plans: [plan(D(0), ['a'], { servings: 8 })], book, servings: 4, pantry, items: [] });
    expect(l.find((n) => n.name === 'sour cream')!.buy).toBe('2 tubs');
  });
  it('adds what it doesn’t know by unit, and never loses it', () => {
    const [n] = listOf([[D(0), ['1 tbsp dragon fruit powder']], [D(1), ['2 tsp dragon fruit powder', 'dragon fruit powder']]]);
    expect(n).toMatchObject({ name: 'dragon fruit powder', aisle: 'other', buy: '1⅔ tbsp' });
  });
  it('knows what’s always in the pantry', () => {
    expect(listOf([[D(0), ['2 tbsp olive oil', '1 lemon']]]).map((n) => [n.name, n.pantry])).toEqual([['olive oil', true], ['lemon', false]]);
  });
  it('puts a ticked item back when a new dinner needs more', () => {
    const tick: ItemRecord = { id: 'need:lemon', name: 'lemon', aisle: 'produce', manual: false, dates: [D(0)], done: true };
    expect(listOf([[D(0), ['1 lemon']]], [tick])[0]!.done).toBe(true);
    expect(listOf([[D(0), ['1 lemon']], [D(2), ['1 lemon']]], [tick])[0]!.done).toBe(false);
  });
  it('walks the store in the order you set', () => {
    const l = listOf([[D(0), ['1 lemon', '1 cup milk', '1 (15 oz) can black beans']]]);
    expect(byAisle(l, ['cans', 'dairy', 'produce']).map((g) => g.aisle)).toEqual(['cans', 'dairy', 'produce']);
    expect(byAisle(l, ['dairy']).flatMap((g) => g.lines)).toHaveLength(3);
  });
});

describe('open pieces across a week', () => {
  const book = new Map([
    ['half', quick('half', ['1/2 head cabbage'])],
    ['quarter', quick('quarter', ['1/4 head cabbage'])],
    ['spinach', quick('spinach', ['4 cups spinach'])]
  ]);
  it('leaves the other half open until a dinner takes it', () => {
    const one = openPieces([plan(D(1), ['half'])], book, 4);
    expect(one[0]).toMatchObject({ name: 'green cabbage', left: 0.5, openedOn: D(1), closedOn: null });
    expect(pieceText(one[0]!, one[0]!.left)).toBe('½ green cabbage');
    const two = openPieces([plan(D(1), ['half']), plan(D(4), ['half'])], book, 4);
    expect(two).toHaveLength(1);
    expect(two[0]).toMatchObject({ closedOn: D(4) });
  });
  it('shrinks when a dinner takes a part', () => {
    const p = openPieces([plan(D(1), ['half']), plan(D(3), ['quarter'])], book, 4);
    expect(p[0]!.takenBy).toMatchObject([{ date: D(3), recipeId: 'quarter', left: 0.25, grams: 225 }]);
    expect(openOn(p, D(4))).toHaveLength(1);
  });
  it('goes by the date it keeps, and ignores skipped dinners', () => {
    const p = openPieces([plan(D(0), ['spinach']), plan(D(6), ['spinach'])], book, 4);
    expect(p).toHaveLength(2);
    expect(openOn(p, D(5))).toHaveLength(1);
    expect(openPieces([plan(D(0), ['half'], { status: 'skipped' })], book, 4)).toEqual([]);
  });
});

describe('the list looks in the fridge first', () => {
  const book = new Map([
    ['fry', quick('Fry', ['1/2 head cabbage', '4 cups spinach'])],
    ['pie', quick('Pie', ['1/4 head cabbage'])],
    ['slaw', quick('Slaw', ['3/4 head cabbage'])],
    ['two', quick('Two', ['2 1/4 head cabbage'])],
    ['salad', quick('Salad', ['4 cups spinach'])],
    ['taco', quick('Taco', ['1/2 cup cilantro'])],
    ['soup', quick('Soup', ['cilantro, for serving'])],
    ['loose', quick('Loose', ['1/4 head cabbage (optional)'])]
  ]);
  const cooked = plan(D(1), ['fry'], { status: 'cooked' });
  const shop = (dinners: ReturnType<typeof plan>[], o: { items?: ItemRecord[]; before?: ReturnType<typeof plan>[] } = {}) =>
    buildList({ plans: dinners, all: [...(o.before ?? [cooked]), ...dinners], book, servings: 4, pantry, items: o.items ?? [] });
  const cabbage = (l: ReturnType<typeof shop>) => l.find((n) => n.id === 'need:green cabbage')!;
  const gone = (key: string, day: string): ItemRecord => ({ id: goneId(key), name: 'green cabbage', aisle: 'produce', manual: false, dates: [day], done: false });

  it('leaves out what there’s enough of, and says where it’s from', () => {
    const n = cabbage(shop([plan(D(3), ['pie'])]));
    expect(n).toMatchObject({ covered: true, buy: '', fridge: [{ left: 0.5, first: D(3) }] });
    expect(fridgeLine(n, () => 'Tuesday')).toBe('green cabbage, from Tuesday');
  });
  it('buys only what’s missing when there’s not quite enough', () => {
    expect(cabbage(shop([plan(D(3), ['slaw'])]))).toMatchObject({ covered: false, buy: '1 head', fridge: [{ left: 0.5 }] });
    // 2¼ heads would be 3, but half of 1 is open already.
    expect(cabbage(shop([plan(D(3), ['two'])], { before: [] })).buy).toBe('3 heads');
    expect(cabbage(shop([plan(D(3), ['two'])])).buy).toBe('2 heads');
    expect(cabbage(shop([plan(D(3), ['pie']), plan(D(4), ['slaw'])])).buy).toBe('1 head');
  });
  it('buys it again when the open one goes bad before the dinner', () => {
    const at = (n: number) => shop([plan(D(n), ['salad'])]).find((x) => x.name === 'spinach')!;
    expect(at(6)).toMatchObject({ covered: true });
    expect(at(7)).toMatchObject({ covered: false, buy: '1 bag', fridge: [] });
  });
  it('shares 1 piece between dinners in order', () => {
    expect(cabbage(shop([plan(D(3), ['pie']), plan(D(4), ['pie'])]))).toMatchObject({ covered: true });
    expect(cabbage(shop([plan(D(3), ['pie']), plan(D(4), ['pie']), plan(D(5), ['pie'])]))).toMatchObject({ covered: false, buy: '1 head' });
  });
  it('keeps a piece for a planned dinner you aren’t shopping for', () => {
    const own = plan(D(2), ['fry'], { shop: false });
    expect(cabbage(shop([plan(D(3), ['pie'])], { before: [cooked, own] }))).toMatchObject({ covered: false, buy: '1 head' });
  });
  it('doesn’t count on a pack that isn’t bought yet', () => {
    expect(cabbage(shop([plan(D(3), ['fry']), plan(D(4), ['pie'])], { before: [] }))).toMatchObject({ covered: false, buy: '1 head', fridge: [] });
  });
  it('buys 2 when the first would go bad in between', () => {
    expect(shop([plan(D(0), ['salad']), plan(D(7), ['salad'])], { before: [] }).find((n) => n.name === 'spinach')!.buy).toBe('2 bags');
  });
  it('puts it back when someone says it’s gone, and leaves it out again', () => {
    const key = `green cabbage:${D(1)}`;
    const back = cabbage(shop([plan(D(3), ['pie'])], { items: [gone(key, D(3))] }));
    expect(back).toMatchObject({ covered: false, buy: '1 head', fridge: [], putBack: [key], done: false });
    expect(cabbage(shop([plan(D(3), ['pie'])], { items: [{ ...gone(key, D(3)), deleted: true }] }))).toMatchObject({ covered: true, putBack: [] });
  });
  it('a dinner that already used the piece doesn’t open a new one', () => {
    const before = [cooked, plan(D(2), ['pie'], { status: 'cooked' })];
    const key = `green cabbage:${D(1)}`;
    expect(cabbage(shop([plan(D(4), ['pie'])], { before, items: [gone(key, D(4))] }))).toMatchObject({ covered: false, buy: '1 head' });
  });
  it('takes a garnish without an amount from an open bunch', () => {
    const before = [plan(D(1), ['taco'], { status: 'cooked' })];
    const at = (n: number) => shop([plan(D(n), ['soup'])], { before }).find((x) => x.name === 'cilantro')!;
    expect(at(3).covered).toBe(true);
    expect(at(9).covered).toBe(false);
  });
  it('an optional ingredient opens nothing', () => {
    expect(openPieces([plan(D(1), ['loose'])], book, 4)).toEqual([]);
  });
  it('says the same as the week in the sample kitchen, on every day', () => {
    for (let i = 0; i < 7; i++) {
      const now = addDays('2026-12-21', i);
      const all = live(sampleTables(now).plan);
      const next = all.filter((p) => p.kind === 'cook' && p.status === 'planned' && p.date >= now);
      const list = buildList({ plans: next, all, book: sampleBook, servings: 3, pantry: [], items: [] });
      for (const piece of openPieces(all, sampleBook, 3).filter((x) => !next.some((p) => p.id === x.openedIn) && x.openedOn <= now)) {
        const n = list.find((x) => x.id === `need:${piece.name}`);
        const used = piece.takenBy.filter((x) => x.date >= now && next.some((p) => p.id === x.planId));
        if (used.length) expect(n!.fridge.map((f) => f.piece.key), `${now} ${piece.name}`).toContain(piece.key);
        if (used.length && !piece.closedOn) expect(n!.covered, `${now} ${piece.name}`).toBe(true);
      }
    }
  });
});

describe('suggestions', () => {
  const tables = sampleTables('2026-05-14');
  const plans = live(tables.plan);
  it('moves recipes that use what’s open to the front, and says so', () => {
    const [first] = suggest({ date: '2026-05-16', plans, book: sampleBook, totals: () => 40, rating: () => 4, servings: 3 });
    expect(first!.recipeId).toBe('chicken-leek-pot-pies');
    expect(first!.reasons[0]).toMatch(/^uses the .*cabbage/);
  });
  it('never suggests a side, a dessert, or this week’s dinners', () => {
    const all = suggest({ date: '2026-05-16', plans, book: sampleBook, totals: () => 40, rating: () => null, servings: 3 }).map((s) => s.recipeId);
    for (const id of ['lemon-tart', 'baguettes', 'roasted-carrots', 'fish-cakes', 'red-lentil-soup']) expect(all).not.toContain(id);
  });
});

describe('the sample kitchen', () => {
  it('has 28 recipes that read without a question', () => {
    expect(sampleBook.size).toBe(28);
    for (const [id, r] of sampleBook) {
      expect([id, r.problems]).toEqual([id, []]);
      expect(r.note, id).toBeTruthy();
      expect(r.photo, id).toBeTruthy();
      expect(r.ingredients.filter((i) => !i.known).map((i) => i.raw)).toEqual([]);
    }
  });
  it('has every photo once', () => {
    const photos = [...sampleBook.values()].map((r) => r.photo);
    expect(new Set(photos).size).toBe(28);
  });
  it('plans 5 weeks around any day', () => {
    for (let i = 0; i < 7; i++) {
      const now = addDays('2026-12-28', i);
      const t = sampleTables(now);
      const dates = live(t.plan).map((p) => p.date).sort();
      expect(dates[0]).toBe(addDays(weekStart(now), -21));
      expect(live(t.plan).filter((p) => p.date >= now).every((p) => p.status === 'planned')).toBe(true);
      const all = live(t.plan);
      expect(all.some((p) => p.status === 'skipped') && all.some((p) => p.movedFrom) && all.some((p) => p.kind === 'leftovers') && all.some((p) => p.kind === 'takeout')).toBe(true);
      expect(all.every((p) => p.kind !== 'cook' || p.recipeIds.length)).toBe(true);
      expect(weekday(weekStart(now))).toBe(1);
    }
  });
  it('uses every amount in the steps that the ingredients promise', () => {
    for (const [id, r] of sampleBook) {
      const steps = r.steps.map((s) => s.text.toLowerCase()).join(' ');
      for (const i of r.ingredients) {
        const word = i.item.toLowerCase().replace(/s$/, '').split(' ').at(-1)!;
        expect(steps.includes(word) || steps.includes(word.slice(0, 5)), `${id}: ${i.raw}`).toBe(true);
      }
    }
  });
});

describe('scaling a recipe', () => {
  const loaf = sampleBook.get('country-loaf')!;
  const tart = sampleBook.get('lemon-tart')!;
  const soup = sampleBook.get('red-lentil-soup')!;
  it('grows the pot, not the simmer', () => {
    const simmer = soup.steps[3]!;
    expect(stepMinutes(simmer, 2)).toBe(simmer.minutes);
    expect(scalePot(simmer, 2)).toMatchObject({ size: { kind: 'quarts', n: 12 }, changed: true });
    expect(stepMinutes(soup.steps[0]!, 2)).toBeGreaterThan(soup.steps[0]!.minutes);
  });
  it('roasts bigger pieces for longer', () => {
    const roast = sampleBook.get('roast-chicken')!.steps.find((s) => s.bySize)!;
    expect(stepMinutes(roast, 2)).toBeGreaterThan(roast.minutes);
    expect(stepMinutes(roast, 2)).toBeLessThan(roast.minutes * 2);
  });
  it('works a full pan in rounds', () => {
    const fry = sampleBook.get('beef-and-broccoli')!.steps[4]!;
    expect(scalePot(fry, 2)!.count).toBe(2);
  });
  it('warns bakers about the pan', () => {
    expect(scaleAdvice(tart, 16).join(' ')).toMatch(/Pan size/);
    expect(scaleAdvice(loaf, 16).join(' ')).toMatch(/Baking doesn’t scale/);
    expect(scaleAdvice(tart, 8)).toEqual([]);
  });
});
