import { addDays, weekStart, type Day } from './dates';
import { blank, fieldRules, live, type Change, type Kind, type PlanRecord, type RecipeRecord, type Tables } from './records';
import { parseRecipe } from './recipe';
import { samplePeople, samplePlans, sampleRecipes, sampleTables, withoutFamily } from './sample';

// Making the sample kitchen your own: an empty one, or the recipes without the
// household. What someone added or changed is found first, so it's never
// removed without asking.

/** "empty" clears everything. "recipes" keeps the recipes and clears the plan, people, and notes. */
export type ClearMode = 'empty' | 'recipes';
export type Own = { recipes: string[]; dinners: Day[]; notes: number; ratings: number; items: string[]; people: string[] };

const sameFields = (kind: Kind, a: object, b: object, skip: string[] = []) =>
  Object.keys(fieldRules[kind]).every((f) => {
    const of = (r: object) => JSON.stringify((r as Record<string, unknown>)[f] ?? (blank[kind] as Record<string, unknown>)[f]);
    return f === 'deleted' || skip.includes(f) || of(a) === of(b);
  });

/**
 * The day the sample was planned around. A browser that made the kitchen knows
 * it. Another device finds the day whose sample fits the plan best.
 */
export function sampleDay(plans: PlanRecord[], hint: Day): Day {
  const score = (day: Day) => {
    const sample = samplePlans(day);
    return plans.filter((p) => sample[p.id] && sameFields('plan', p, sample[p.id]!)).length;
  };
  let best = hint;
  let most = score(hint);
  if (most === plans.length) return best;
  const weeks = new Set(plans.flatMap((p) => [-1, 0, 1, 2, 3].map((k) => addDays(weekStart(p.date), k * 7))));
  // A kitchen used for years has many weeks, and only the first ones can hold the sample.
  for (const week of [...weeks].sort().slice(0, 12))
    for (let d = 0; d < 7; d++) {
      const n = score(addDays(week, d));
      if (n > most) [best, most] = [addDays(week, d), n];
    }
  return best;
}

const sampleText = new Map(sampleRecipes.map((r) => [r.id, [r.text, withoutFamily(r.text)]]));
const isSampleRecipe = (r: RecipeRecord) => Boolean(sampleText.get(r.id)?.includes(r.text)) && !r.versionOf && !r.shareToken && (r.photo === null || !r.photo.includes(':'));

function split(tables: Tables, hint: Day) {
  const plans = live(tables.plan);
  const sample = sampleTables(sampleDay(plans, hint));
  const mine = <T extends { id: string }>(rows: T[], is: (r: T) => boolean) => ({ own: rows.filter((r) => !is(r)), sample: rows.filter(is) });
  return {
    recipe: mine(live(tables.recipe), isSampleRecipe),
    plan: mine(plans, (p) => Boolean(sample.plan[p.id]) && sameFields('plan', p, sample.plan[p.id]!)),
    log: mine(live(tables.log), (l) => Boolean(sample.log[l.id]) && sameFields('log', l, sample.log[l.id]!, ['date'])),
    items: live(tables.item),
    people: tables.store.main?.people ?? []
  };
}

/** What this clearing would take that isn't the sample's. */
export function ownIn(tables: Tables, mode: ClearMode, hint: Day): Own {
  const s = split(tables, hint);
  return {
    recipes: mode === 'empty' ? s.recipe.own.map((r) => parseRecipe(r.text).title) : [],
    dinners: s.plan.own.map((p) => p.date).sort(),
    notes: s.log.own.filter((l) => l.kind === 'note').length,
    ratings: s.log.own.filter((l) => l.kind === 'rating' && l.stars > 0).length,
    items: mode === 'empty' ? s.items.filter((i) => i.manual).map((i) => i.name) : [],
    people: s.people.filter((p) => !samplePeople.includes(p))
  };
}
export const ownCount = (o: Own) => o.recipes.length + o.dinners.length + o.notes + o.ratings + o.items.length + o.people.length;

/** The changes that clear the kitchen. `keepOwn` leaves what `ownIn` found, and the recipes it needs. */
export function clearChanges(tables: Tables, mode: ClearMode, keepOwn: boolean, hint: Day): Change[] {
  const s = split(tables, hint);
  const gone = (kind: Kind, rows: { id: string }[]): Change[] => rows.map((r) => ({ kind, id: r.id, fields: { deleted: true } }));
  const out: Change[] = [];
  const plans = keepOwn ? s.plan.sample : [...s.plan.sample, ...s.plan.own];
  const logs = keepOwn ? s.log.sample : [...s.log.sample, ...s.log.own];
  out.push(...gone('plan', plans), ...gone('log', logs));

  const keptDays = new Set(keepOwn ? s.plan.own.map((p) => p.date) : []);
  // Ticks belong to dinners, and go when the dinners go.
  out.push(...gone('item', s.items.filter((i) => (i.manual ? mode === 'empty' && !keepOwn : !i.dates.some((d) => keptDays.has(d))))));

  if (mode === 'empty') {
    const needed = new Set(keepOwn ? [...s.plan.own.flatMap((p) => p.recipeIds), ...s.log.own.map((l) => l.recipeId), ...s.recipe.own.flatMap((r) => r.versionOf ?? [])] : []);
    out.push(...gone('recipe', [...s.recipe.sample.filter((r) => !needed.has(r.id)), ...(keepOwn ? [] : s.recipe.own)]));
  } else
    for (const r of s.recipe.sample) {
      const text = withoutFamily(r.text);
      if (text !== r.text) out.push({ kind: 'recipe', id: r.id, fields: { text } });
    }

  const people = keepOwn ? s.people.filter((p) => !samplePeople.includes(p)) : [];
  if (people.length !== s.people.length) out.push({ kind: 'store', id: 'main', fields: { people } });
  return out;
}

/** What was cleared, kept in this browser so it can come back. */
export type Cleared = { on: Day; before: Change[]; after: Change[] };

export function remember(tables: Tables, after: Change[], on: Day): Cleared {
  const before = after.map((c): Change => {
    const row = tables[c.kind][c.id] as unknown as Record<string, unknown>;
    // Recipe texts stay where they are when a recipe is deleted; the rest travels whole.
    const names = c.kind === 'recipe' || c.kind === 'store' ? Object.keys(c.fields) : Object.keys(fieldRules[c.kind]);
    return { kind: c.kind, id: c.id, fields: Object.fromEntries(names.map((f) => [f, row[f] ?? (blank[c.kind] as Record<string, unknown>)[f]])) };
  });
  return { on, before, after };
}

/** Brings it back, around whatever was added since. */
export function bringBack(tables: Tables, cleared: Cleared): Change[] {
  return cleared.before.flatMap((c, i): Change[] => {
    const now = tables[c.kind][c.id] as unknown as Record<string, unknown> | undefined;
    if (!now) return [];
    if (c.kind === 'store') return [{ ...c, fields: { people: [...new Set([...(c.fields.people as string[]), ...(now.people as string[])])].slice(0, 20) } }];
    if ('text' in c.fields && c.kind === 'recipe') return now.text === cleared.after[i]!.fields.text ? [c] : [];
    // A new dinner on the same day stays.
    return now.deleted ? [c] : [];
  });
}
