import { describe, expect, it } from 'vitest';
import { parseRecipe } from '~/kitchen/recipe';
import { axis, check, dependencies, weave, type Dish, type Score } from '~/kitchen/weave';
import { config } from '~/weeknight.config';
import { quick, sampleBook } from './helpers/book';

const dish = (id: string, servings = sampleBook.get(id)!.servings): Dish => ({ id, recipe: sampleBook.get(id)!, servings });

function assertPossible(s: Score) {
  const hands = s.steps.filter((p) => p.step.hands).sort((a, b) => a.start - b.start);
  for (let i = 1; i < hands.length; i++) expect(hands[i]!.start).toBeGreaterThanOrEqual(hands[i - 1]!.end);
  const oven = s.steps.filter((p) => p.step.kind === 'oven' && p.step.temp);
  for (const a of oven)
    for (const b of oven)
      if (a.step.temp !== b.step.temp && a.start <= b.start)
        expect(b.start - a.end).toBeGreaterThanOrEqual(config.limits.ovenChangeMinutes);
  const by = new Map(s.steps.map((p) => [p.key, p]));
  for (const p of s.steps) {
    expect(p.end).toBeLessThanOrEqual(0);
    for (const d of p.deps) expect(by.get(d)!.end).toBeLessThanOrEqual(p.start);
  }
}

const ids = [...sampleBook.keys()];
const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b] as const));

describe('the woven score', () => {
  it('works for every sample recipe, for 1 to 12 people', () => {
    for (const id of ids) for (const n of [1, 4, 12]) assertPossible(weave([dish(id, n)]));
  });
  it(`never needs 2 pairs of hands or 2 oven temperatures, in all ${pairs.length} pairs`, () => {
    for (const [a, b] of pairs) assertPossible(weave([dish(a), dish(b)]));
  });
  it('holds for meals of 3 dishes', () => {
    for (let i = 0; i + 2 < ids.length; i += 1) assertPossible(weave([dish(ids[i]!), dish(ids[i + 1]!), dish(ids[(i * 7 + 3) % ids.length]!)]));
  });
  it('shares the oven when temperatures match, and heats it once', () => {
    const s = weave([dish('roast-chicken'), dish('hasselback-potatoes'), dish('roasted-carrots')]);
    expect(s.steps.filter((p) => p.step.text.startsWith('Heat the oven'))).toHaveLength(1);
    expect(s.total).toBeLessThan(110);
    expect(s.early).toEqual([]);
  });
  it('gives each recipe its own pot, even with the same name', () => {
    const a = quick('A', ['1 onion'], ['[Pot, 10 min, alone] Boil.']);
    const s = weave([{ id: 'a', recipe: a, servings: 4 }, { id: 'b', recipe: a, servings: 4 }]);
    expect(s.lanes).toHaveLength(2);
    expect(s.total).toBe(10);
  });
  it('gives the same answer every time', () => {
    const go = () => weave([dish('butter-chicken'), dish('lemon-tart')]).steps.map((p) => p.start);
    expect(go()).toEqual(go());
  });
});

describe('ready at 6:30', () => {
  const now = new Date(2026, 4, 14, 17, 45);
  const at = (h: number, m: number) => new Date(2026, 4, 14, h, m);
  it('gives a start time when it works', () => {
    const d = [dish('beef-and-broccoli')];
    const v = check(weave(d), d, at(18, 30), now);
    expect(v.ok && v.start.getTime()).toBe(at(18, 30).getTime() - weave(d).total * 60_000);
  });
  it('says why not, and offers a time that works', () => {
    const d = [dish('slow-lamb-shoulder')];
    const s = weave(d);
    const v = check(s, d, at(18, 30), now);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.why).toMatch(/^Slow lamb shoulder with beet yogurt takes 4 h 49 min/);
    expect(check(s, d, v.offer, now).ok).toBe(true);
    expect(v.offer.getMinutes() % 5).toBe(0);
  });
  it('blames the oven when 2 temperatures collide', () => {
    const d = [dish('hasselback-potatoes'), dish('chicken-leek-pot-pies')];
    const s = weave(d);
    expect(s.early.some((e) => /oven can’t be/.test(e.why))).toBe(true);
  });
});

describe('reading steps', () => {
  it('lets a step wait for 1 other step only', () => {
    const r = quick('T', ['1 onion'], ['[Hands, 5 min] a', '[Pot, 20 min, alone] b', '[Hands, 5 min, meanwhile] c', '[Hands, 2 min, after 1] d', '[Hands, 1 min] e']);
    expect(dependencies(r.steps)).toEqual([[], [0], [], [0], [1, 2, 3]]);
  });
  it('works out pots and times from plain sentences', () => {
    const r = parseRecipe('Soup\n\nIngredients\n1 onion\n\nMethod\n1. Chop the onion.\n2. Simmer for 20 to 25 minutes.\n3. Bake at 400°F for 1 hour 10 minutes.\n4. Sear in a skillet for 5 minutes.');
    expect(r.steps.map((s) => [s.lane, s.minutes, s.hands])).toEqual([
      ['Hands', 5, true],
      ['Pot', 25, false],
      ['Oven', 70, false],
      ['Pan', 5, true]
    ]);
    expect(r.steps[2]!.temp).toBe(400);
    expect(r.steps[0]!.guessed).toContain('time');
  });
  it('keeps every line it can’t place, with a reason', () => {
    const r = parseRecipe('Stew\nServes: 4\nIngredients\nsomething crunchy\n2 cups\nSteps\n[Pot, 5 min]');
    expect(r.problems.map((p) => p.text)).toEqual(['something crunchy', '2 cups', '[Pot, 5 min]']);
    expect(r.ingredients).toHaveLength(2);
    expect(r.steps).toHaveLength(1);
  });
});

it('folds long quiet stretches but keeps time in order', () => {
  const s = weave([dish('country-loaf')]);
  const a = axis(s, 6);
  expect(a.width).toBeLessThan(s.total * 6 * 0.5);
  expect(a.cuts.length).toBeGreaterThan(0);
  let last = -1;
  for (let m = -s.total; m <= 0; m += 5) {
    expect(a.x(m)).toBeGreaterThanOrEqual(last);
    last = a.x(m);
  }
});
