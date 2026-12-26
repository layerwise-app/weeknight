import { toast } from 'sonner';
import { current, edit, readRecipe } from './store';
import { setSession, type Session } from './cook';
import { clockText, dayName, onDay, today, type Day } from '~/kitchen/dates';
import { blank, fieldRules, live, planId, type Change, type Meal, type PlanRecord, type PlanStatus } from '~/kitchen/records';
import { stepParts } from '~/kitchen/scale';
import { check, weave, type Placed, type Score } from '~/kitchen/weave';
import { config, type Units } from '~/weeknight.config';

/** Makes changes and offers the way back. */
export function editWithUndo(message: string, changes: Change[]) {
  const before = changes.map((c): Change => {
    const row = (current().tables[c.kind] as Record<string, Record<string, unknown>>)[c.id];
    const fields = row ? Object.fromEntries(Object.keys(c.fields).map((f) => [f, row[f] ?? (blank[c.kind] as Record<string, unknown>)[f]])) : { deleted: true };
    return { kind: c.kind, id: c.id, fields };
  });
  edit(changes);
  toast(message, { action: { label: 'Undo', onClick: () => edit(before) } });
}

const fieldsOf = (p: PlanRecord) => Object.fromEntries(Object.keys(fieldRules.plan).map((f) => [f, p[f as keyof PlanRecord] ?? (blank.plan as Record<string, unknown>)[f]]));
const at = (id: string): PlanRecord | null => {
  const p = current().tables.plan[id];
  return p && !p.deleted ? p : null;
};
export const splitId = (id: string) => ({ date: id.slice(0, 10), meal: id.slice(11) as Meal });

export function titleOf(p: PlanRecord): string {
  const names = p.recipeIds.map((id) => current().tables.recipe[id]).filter(Boolean).map((r) => readRecipe(r!.text).title);
  if (p.kind === 'takeout') return p.label || 'Takeout';
  return names.join(' and ') || p.label || 'Dinner';
}

/** The same in a few words: "Flat roast chicken and 2 more". */
export function shortTitle(p: PlanRecord): string {
  const more = p.recipeIds.length - 1;
  return more > 0 ? `${titleOf({ ...p, recipeIds: p.recipeIds.slice(0, 1) })} and ${more} more` : titleOf(p);
}

/** Moves a meal to another day. 2 meals change places. */
export function moveMeal(fromId: string, toId: string) {
  const a = at(fromId);
  if (!a || fromId === toId) return;
  const b = at(toId);
  const from = splitId(fromId);
  const to = splitId(toId);
  const place = (p: PlanRecord, where: { date: Day; meal: Meal }): Change => {
    const first = p.movedFrom ?? p.date;
    // A dinner that goes to another day is a plan again, unless it's done.
    const status: PlanStatus = p.status === 'skipped' ? 'planned' : p.status;
    return { kind: 'plan', id: planId(where.date, where.meal), fields: { ...fieldsOf(p), ...where, status, movedFrom: first === where.date ? null : first } };
  };
  const changes: Change[] = [place(a, to), b ? place(b, from) : { kind: 'plan', id: fromId, fields: { deleted: true } }];
  // What's already bought for a dinner stays bought when it moves.
  for (const i of live(current().tables.item)) {
    if (i.manual || !i.done || !(i.dates.includes(from.date) || (b && i.dates.includes(to.date)))) continue;
    changes.push({ kind: 'item', id: i.id, fields: { dates: [...new Set([...i.dates, to.date, ...(b ? [from.date] : [])])].slice(-60) } });
  }
  editWithUndo(b ? `Changed places: ${shortTitle(a)}, and ${shortTitle(b)}.` : `${shortTitle(a)} moved to ${dayName(to.date)}.`, changes);
}

/** Puts a recipe on a day, beside what's there when there's room. */
export function planRecipe(recipeId: string, toId: string) {
  const { date, meal } = splitId(toId);
  const there = at(toId);
  const title = readRecipe(current().tables.recipe[recipeId]!.text).title;
  if (there?.kind === 'cook' && there.status === 'planned') {
    if (there.recipeIds.includes(recipeId)) return void toast(`${title} is already on ${dayName(date)}.`);
    if (there.recipeIds.length >= config.limits.recipesPerMeal) return void toast.error(`${dayName(date)} already has ${config.limits.recipesPerMeal} dishes. 1 cook can’t do more.`);
    return editWithUndo(`${title} joins ${shortTitle(there)} on ${dayName(date)}.`, [{ kind: 'plan', id: toId, fields: { recipeIds: [...there.recipeIds, recipeId] } }]);
  }
  editWithUndo(`${title} is on ${dayName(date)}.`, [putMeal(date, meal, { recipeIds: [recipeId] })]);
}

/** A fresh meal on a day, whatever was there before. */
export const putMeal = (date: Day, meal: Meal, fields: Partial<PlanRecord>): Change => ({
  kind: 'plan',
  id: planId(date, meal),
  fields: { ...blank.plan, date, meal, ...fields, deleted: false }
});

export function setStatus(p: PlanRecord, status: PlanStatus) {
  const said = { cooked: 'Cooked. Well done.', skipped: `${shortTitle(p)} is skipped. What was open stays open.`, planned: `${shortTitle(p)} is back on the plan.` }[status];
  editWithUndo(said, [{ kind: 'plan', id: p.id, fields: { status } }]);
}

// ---- Scores ----------------------------------------------------------------------

export type DishText = { id: string; text: string; servings: number };
const scores = new Map<string, Score>();
export function scoreOf(dishes: DishText[]): Score {
  const key = dishes.map((d) => `${d.id}:${d.servings}:${d.text}`).join('\u0000');
  let s = scores.get(key);
  if (!s) {
    if (scores.size > 400) scores.clear();
    s = weave(dishes.map((d) => ({ id: d.id, recipe: readRecipe(d.text), servings: d.servings })));
    scores.set(key, s);
  }
  return s;
}
/** Each step's words, with amounts for this many people. */
export const wordsFor = (dishes: DishText[], units: Units) => (p: Placed) => {
  const d = dishes[p.dish]!;
  return stepParts(p.step.text, d.servings / readRecipe(d.text).servings, units).map((x) => x.text).join('');
};
export const fullDishes = (dishes: DishText[]) => dishes.map((d) => ({ id: d.id, recipe: readRecipe(d.text), servings: d.servings }));

/** Opens cook mode. When the time asked for can't work, uses the first one that can. */
export function startCooking(dishes: DishText[], readyAt: string, plan: string | null, ready?: Date) {
  const now = new Date();
  const wanted = ready ?? onDay(today(), readyAt);
  const v = check(scoreOf(dishes), fullDishes(dishes), wanted, now);
  const s: Session = { v: 1, dishes, readyAt: (v.ok ? wanted : v.offer).getTime(), beganAt: now.getTime(), done: {}, started: {}, view: null, timers: [], finishedAt: null, planId: plan };
  setSession(s);
}
export const timeText = clockText;
