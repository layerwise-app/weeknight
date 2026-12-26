import { config } from '~/weeknight.config';
import { addDays, daysBetween, type Day } from './dates';
import { catalogByName, type CatalogItem } from './catalog';
import { grams } from './ingredient';
import type { ItemRecord, PlanRecord } from './records';
import type { Recipe } from './recipe';

export type Cookbook = Map<string, Recipe>;

export type OpenPiece = {
  key: string;
  name: string;
  item: CatalogItem;
  /** How much of a pack is left, from 0 to 1. */
  left: number;
  /** The same on the day it was opened. */
  first: number;
  openedOn: Day;
  /** The id of the dinner that opened it. */
  openedIn: string;
  openedBy: string;
  goesBy: Day;
  /** Dinners that took some of it, in order. */
  takenBy: { date: Day; planId: string; recipeId: string; grams: number; left: number }[];
  /** The dinner that finished it. */
  closedOn: Day | null;
};

export const people = (p: PlanRecord, fallback: number) => p.servings ?? fallback;

/** Grams of each known ingredient a dinner needs. */
export function needsOf(recipe: Recipe, servings: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of recipe.ingredients) {
    if (i.optional) continue;
    const g = i.known ? grams(i) : null;
    if (g) out.set(i.known!, (out.get(i.known!) ?? 0) + (g * servings) / recipe.servings);
  }
  return out;
}

/**
 * The fridge isn't always what the plan thinks. When someone says a piece isn't
 * there, that's kept as an item: "gone:spinach:2026-05-12", from a day on.
 */
export type Gone = ReadonlyMap<string, Day>;
export const goneId = (key: string) => `gone:${key}`.slice(0, 80);
export const goneFrom = (items: ItemRecord[]): Gone => new Map(items.filter((i) => !i.deleted && i.id.startsWith('gone:') && i.dates[0]).map((i) => [i.id.slice(5), i.dates[0]!]));

/** Whether a piece can still go into a dinner on this day. */
export const goodOn = (p: OpenPiece, day: Day, gone: Gone = new Map()) => day <= p.goesBy && !(gone.has(p.key) && day >= gone.get(p.key)!);

/**
 * Follows every pack that gets opened: Tuesday's stir-fry needs half a
 * cabbage, so half a cabbage stays open until another dinner takes it or it
 * has been open too long.
 */
export function openPieces(plans: PlanRecord[], book: Cookbook, servings: number, gone: Gone = new Map()): OpenPiece[] {
  const all: OpenPiece[] = [];
  const open = new Map<string, OpenPiece>();
  const dinners = plans
    .filter((p) => !p.deleted && p.kind === 'cook' && p.status !== 'skipped')
    .sort((a, b) => a.date.localeCompare(b.date) || a.meal.localeCompare(b.meal));
  for (const p of dinners)
    for (const recipeId of p.recipeIds) {
      const recipe = book.get(recipeId);
      if (!recipe) continue;
      for (const [name, amount] of needsOf(recipe, people(p, servings))) {
        const item = catalogByName.get(name)!;
        if (!item.keeps || item.pantry) continue;
        let need = amount / item.sold.grams;
        const piece = open.get(name);
        if (piece && goodOn(piece, p.date, gone)) {
          const take = Math.min(piece.left, need);
          piece.left -= take;
          need -= take;
          piece.takenBy.push({ date: p.date, planId: p.id, recipeId, grams: take * item.sold.grams, left: piece.left });
          if (piece.left < config.limits.openPieceFrom) {
            piece.closedOn = p.date;
            open.delete(name);
          }
        }
        if (need <= 0.04) continue;
        const left = Math.max(0, Math.ceil(need - 0.04) - need);
        if (left < config.limits.openPieceFrom) continue;
        const next: OpenPiece = {
          key: `${name}:${p.date}`,
          name,
          item,
          left,
          first: left,
          openedOn: p.date,
          openedIn: p.id,
          openedBy: recipeId,
          goesBy: addDays(p.date, item.keeps),
          takenBy: [],
          closedOn: null
        };
        open.set(name, next);
        all.push(next);
      }
    }
  return all;
}

/** Pieces still open on a day, the most perishable first. */
export function openOn(pieces: OpenPiece[], day: Day): OpenPiece[] {
  return pieces
    .filter((p) => p.openedOn <= day && p.goesBy >= day && !p.closedOn)
    .sort((a, b) => weight(b) - weight(a) || a.goesBy.localeCompare(b.goesBy));
}
export const weight = (p: OpenPiece) =>
  (p.item.aisle === 'produce' ? 4 : p.item.aisle === 'dairy' ? 2 : 0) + p.left;

const PARTS: [number, string][] = [
  [0.25, '¼'],
  [0.33, '⅓'],
  [0.5, '½'],
  [0.67, '⅔'],
  [0.75, '¾'],
  [0.9, 'most of']
];
export const partText = (left: number) => PARTS.reduce((a, b) => (Math.abs(b[0] - left) < Math.abs(a[0] - left) ? b : a))[1];
/** "½ green cabbage", "⅔ bunch parsley" */
export function pieceText(p: Pick<OpenPiece, 'item' | 'name'>, left: number): string {
  const part = partText(left);
  const unit = p.item.sold.unit;
  const plain = unit === 'each' || unit === 'head';
  return `${part} ${part === 'most of' ? 'a ' : ''}${plain ? '' : `${unit} `}${p.name}`;
}

export function lastCooked(recipeId: string, plans: PlanRecord[], before: Day): Day | null {
  let last: Day | null = null;
  for (const p of plans)
    if (!p.deleted && p.kind === 'cook' && p.status === 'cooked' && p.date <= before && p.recipeIds.includes(recipeId) && (!last || p.date > last)) last = p.date;
  return last;
}

export type Suggestion = { recipeId: string; score: number; reasons: string[] };
const MAINS = ['soup', 'pasta', 'roast', 'salad', 'curry', 'fish', 'beef', 'chicken', 'eggs', 'stir-fry'];
const NOT_DINNER = ['side', 'dessert', 'bread', 'breakfast'];

/**
 * Rules, not AI. Each one adds or takes points and says so in words.
 */
export function suggest(o: {
  date: Day;
  plans: PlanRecord[];
  book: Cookbook;
  totals: (id: string) => number;
  rating: (id: string) => number | null;
  servings: number;
  gone?: Gone;
}): Suggestion[] {
  const plans = o.plans.filter((p) => !p.deleted);
  const open = openOn(openPieces(plans.filter((p) => p.date < o.date), o.book, o.servings, o.gone), o.date).filter((p) => {
    if (o.gone?.has(p.key)) return false;
    // Something planned later in the week may already have a claim on it.
    const later = openPieces(plans, o.book, o.servings, o.gone).find((x) => x.key === p.key);
    return !later || later.left >= config.limits.openPieceFrom;
  });
  const near = plans.filter((p) => Math.abs(daysBetween(p.date, o.date)) <= 6 && p.kind === 'cook');
  const taken = new Set(near.flatMap((p) => p.recipeIds));
  const beside = new Set(
    plans
      .filter((p) => Math.abs(daysBetween(p.date, o.date)) === 1)
      .flatMap((p) => p.recipeIds.flatMap((id) => o.book.get(id)?.tags ?? []))
      .filter((t) => MAINS.includes(t))
  );
  const day = new Date(`${o.date}T12:00:00Z`).getUTCDay();
  const weekend = day === 0 || day === 6;
  const out: Suggestion[] = [];
  for (const [id, recipe] of o.book) {
    if (taken.has(id) || recipe.tags.some((t) => NOT_DINNER.includes(t)) || !recipe.steps.length) continue;
    const reasons: [number, string][] = [];
    let score = 0;
    const needs = needsOf(recipe, o.servings);
    const uses = open.filter((p) => needs.has(p.name)).slice(0, 2);
    if (uses.length) {
      // Half a cabbage matters more than half a carton of broth.
      for (const u of uses) score += u.item.aisle === 'produce' ? 45 : u.item.aisle === 'dairy' ? 25 : 8;
      reasons.push([10, `uses the ${uses.map((u) => u.name.replace(/^(green|plain|red) /, '')).join(' and the ')}`]);
    }
    const last = lastCooked(id, plans, o.date);
    const weeks = last ? Math.floor(daysBetween(last, o.date) / 7) : null;
    if (weeks === null) {
      score += 18;
      reasons.push([5, 'not on your plan yet']);
    } else if (weeks >= 2) {
      score += Math.min(weeks, 8) * 4;
      reasons.push([4, `not cooked for ${weeks} weeks`]);
    } else score -= 30;
    const total = o.totals(id);
    if (!weekend && total <= 45) {
      score += 15;
      reasons.push([3, `ready in ${total} minutes`]);
    } else if (!weekend && total > 75) score -= 45;
    if (day === 0 && recipe.tags.includes('slow')) {
      score += 20;
      reasons.push([6, 'a slow one for Sunday']);
    }
    if (recipe.tags.some((t) => beside.has(t))) score -= 15;
    const stars = o.rating(id);
    if (stars) {
      score += (stars - 3) * 8;
      if (stars >= 4.5) reasons.push([2, `rated ${Math.round(stars * 10) / 10} of 5`]);
    }
    out.push({ recipeId: id, score, reasons: reasons.sort((a, b) => b[0] - a[0]).slice(0, 2).map((r) => r[1]) });
  }
  return out.sort((a, b) => b.score - a.score || a.recipeId.localeCompare(b.recipeId));
}
