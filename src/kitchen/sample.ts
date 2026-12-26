import { config } from '~/weeknight.config';
import { catalog } from './catalog';
import { addDays, weekStart, type Day } from './dates';
import { blank, emptyTables, planId, type PlanKind, type PlanStatus, type Tables } from './records';

// The sample kitchen, read from the plain text files in content/.
const files = import.meta.glob('../../content/recipes/*.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const planFile = import.meta.glob('../../content/plan.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const kitchenFile = import.meta.glob('../../content/kitchen.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const sampleRecipes = Object.entries(files).map(([path, text]) => ({
  id: path.split('/').at(-1)!.replace('.txt', ''),
  text: text.trim()
}));

const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const known = new Set(sampleRecipes.map((r) => r.id));

const kitchenLines = lines(Object.values(kitchenFile)[0]!);
const listed = kitchenLines.find((l) => /^people:/i.test(l));
/** The household of the sample, in the order their ratings are listed. */
export const samplePeople: string[] = listed ? listed.slice(7).split(',').map((p) => p.trim()).filter(Boolean) : [...config.defaults.people];

/** A sample recipe without a note that talks about the household. */
export const withoutFamily = (text: string) =>
  text
    .split('\n')
    .filter((l) => !/^note:/i.test(l) || !samplePeople.some((p) => new RegExp(`\\b${p}\\b`).test(l)))
    .join('\n');

/** The sample's 5 weeks around a day. */
export function samplePlans(now: Day): Tables['plan'] {
  const plans: Tables['plan'] = {};
  const start = weekStart(now);
  let week = 0;
  let instead: string[] = [];
  const dishes = (names: string) => names.split(/[+\s]+/).filter((r) => known.has(r)).slice(0, config.limits.recipesPerMeal);
  for (const line of lines(Object.values(planFile)[0]!)) {
    const head = /^week\s+(-?\d+)/i.exec(line);
    if (head) {
      week = +head[1]!;
      continue;
    }
    if (/^today\s/i.test(line)) {
      instead = dishes(line.slice(6));
      continue;
    }
    const m = /^(\w{3})\s+(.+)$/.exec(line);
    const offset = m ? DAYS.indexOf(m[1]!.toLowerCase()) : -1;
    if (!m || offset < 0) continue;
    const shift = (offset - ((config.defaults.weekStartsOn + 6) % 7) + 7) % 7;
    const date = addDays(start, week * 7 + shift);
    let rest = m[2]!;
    let status: PlanStatus = date < now ? 'cooked' : 'planned';
    let movedFrom: Day | null = null;
    let kind: PlanKind = 'cook';
    let label = '';
    const moved = /\s+moved from (\w{3})$/i.exec(rest);
    if (moved) {
      movedFrom = addDays(date, DAYS.indexOf(moved[1]!.toLowerCase()) - offset);
      rest = rest.slice(0, moved.index);
    }
    if (/\s+skipped$/i.test(rest)) {
      status = 'skipped';
      rest = rest.replace(/\s+skipped$/i, '');
    }
    if (/^takeout\b/i.test(rest)) {
      kind = 'takeout';
      label = rest.replace(/^takeout\s*/i, '');
      rest = '';
    } else if (/^leftovers\b/i.test(rest)) {
      kind = 'leftovers';
      rest = rest.replace(/^leftovers\s*/i, '');
    }
    const id = planId(date);
    plans[id] = {
      ...blank.plan,
      id,
      date,
      kind,
      label,
      status,
      movedFrom,
      recipeIds: dishes(rest)
    };
  }

  const tonight = planId(now);
  if (instead.length && plans[tonight]?.kind !== 'cook') plans[tonight] = { ...blank.plan, id: tonight, date: now, recipeIds: instead };
  return plans;
}

/** Builds the sample around a day, usually the visitor's today. */
export function sampleTables(now: Day): Tables {
  const t = emptyTables();
  const start = weekStart(now);
  sampleRecipes.forEach((r, i) => {
    const photo = /^photo:\s*(\S+)/im.exec(r.text)?.[1] ?? null;
    t.recipe[r.id] = { ...blank.recipe, id: r.id, text: r.text, photo, createdAt: i };
  });
  t.plan = samplePlans(now);

  const people = samplePeople;
  let part = '';
  for (const line of kitchenLines) {
    if (/^people:/i.test(line)) continue;
    else if (/^ratings/i.test(line)) part = 'ratings';
    else if (/^notes/i.test(line)) part = 'notes';
    else if (part === 'ratings') {
      const [recipeId, ...stars] = line.split(/\s+/);
      if (!known.has(recipeId!)) continue;
      stars.forEach((s, i) => {
        const who = people[i];
        if (!who) return;
        const id = ratingId(recipeId!, who);
        t.log[id] = { ...blank.log, id, recipeId: recipeId!, kind: 'rating', who, stars: +s, date: start };
      });
    } else if (part === 'notes') {
      const m = /^(\S+)\s+([^:]+):\s*(.+)$/.exec(line);
      if (!m || !known.has(m[1]!)) continue;
      const id = `note:${m[1]}:${m[2]}`;
      // Written on the evening it was last cooked.
      const cooked = Object.values(t.plan).filter((p) => p.status === 'cooked' && p.kind === 'cook' && p.recipeIds.includes(m[1]!));
      const date = cooked.reduce((last, p) => (p.date > last ? p.date : last), '') || now;
      t.log[id] = { ...blank.log, id, recipeId: m[1]!, kind: 'note', who: m[2]!, text: m[3]!, date };
    }
  }
  for (const c of catalog)
    if (c.pantry && c.name !== 'water') t.pantry[c.name] = { id: c.name, name: c.name, always: true };
  t.store.main = { ...blank.store, id: 'main', people: [...people] };
  return t;
}

export const ratingId = (recipeId: string, who: string) => `rating:${recipeId}:${who}`.slice(0, 80);
