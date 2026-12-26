import type { AisleId } from '~/weeknight.config';
import { catalogByName, type CatalogItem } from './catalog';
import type { Day } from './dates';
import { aisleOf, grams, type Amount } from './ingredient';
import { goneFrom, goodOn, openPieces, people, type Cookbook, type OpenPiece } from './plan';
import { dimension, fraction, GRAMS, metricText, ML, unitText, usMass, usVolume } from './quantity';
import type { ItemRecord, PantryRecord, PlanRecord } from './records';

export type Need = {
  /** The id of its tick, like "need:parsley". */
  id: string;
  name: string;
  aisle: AisleId;
  /** "1 bunch", "3", "1¼ lb" */
  buy: string;
  /** What the dinners really use, when that differs from what you buy. */
  uses: string | null;
  for: { date: Day; recipeId: string; title: string }[];
  pantry: boolean;
  done: boolean;
  /** Open pieces these dinners use first. The amount to buy is what's missing. */
  fridge: FromFridge[];
  /** The fridge has all of it, so there's nothing to buy. */
  covered: boolean;
  /** Pieces someone said aren't there. Taking that back leaves it out again. */
  putBack: string[];
};
export type FromFridge = {
  piece: OpenPiece;
  /** How much of the pack was there when the first of these dinners took from it. */
  left: number;
  /** What the last of them leaves. */
  after: number;
  /** The day of the first, and of the last. */
  first: Day;
  last: Day;
};

type Pile = {
  name: string;
  known: CatalogItem | null;
  aisle: AisleId;
  grams: number;
  /** Amounts we can't weigh, added up per unit. */
  loose: Map<string, number>;
  bare: boolean;
  for: Need['for'];
};

const PLURAL: Record<string, string> = { leaf: 'leaves', loaf: 'loaves' };
const plural = (word: string, n: number) =>
  n <= 1 || /(s|peas|greens|broccoli|garlic|ginger|celery)$/.test(word)
    ? word
    : PLURAL[word] ?? (/(ch|sh|x|to)$/.test(word) ? `${word}es` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`);

/** Turns a weight into something you can put in the cart. */
export function buying(item: CatalogItem, total: number): { buy: string; name: string } {
  const { unit, grams: size } = item.sold;
  const byWeight = item.aisle === 'meat' && unit === 'package' && !['firm tofu', 'bacon'].includes(item.name);
  if (byWeight) {
    const w = usMass(total);
    const step = w.unit === 'lb' ? 4 : 1;
    const qty = Math.ceil(w.qty * step - 0.12) / step;
    return { buy: `${fraction(qty)} ${unitText(w.unit, qty)} (${metricText(qty * GRAMS[w.unit]!, false)})`, name: item.name };
  }
  const n = Math.max(1, Math.ceil(total / size - 0.06));
  if (unit === 'each') return { buy: String(n), name: plural(item.name, n) };
  if (unit === 'can') return { buy: `${n} ${plural(unit, n)}`, name: item.name.replace(/^canned /, '') };
  if (unit === 'box' && item.name === 'butter') {
    const sticks = Math.max(1, Math.ceil(total / 113 - 0.06));
    return { buy: `${sticks} ${plural('stick', sticks)}`, name: item.name };
  }
  // A carton holds eggs, a bag holds carrots, but a head is garlic.
  const several = item.grams.each && ['bag', 'carton', 'bunch', 'package', 'box'].includes(unit) && item.grams.each * 1.9 < size;
  return { buy: `${n} ${plural(unit, n)}`, name: several ? plural(item.name, 2) : item.name };
}

function usesText(item: CatalogItem, total: number): string | null {
  if (item.liquid && item.grams.cup) {
    const v = usVolume((total / item.grams.cup) * ML.cup!);
    return `${fraction(v.qty)} ${unitText(v.unit, v.qty)}`;
  }
  const packs = total / item.sold.grams;
  if (Math.abs(packs - Math.round(packs)) < 0.07) return null;
  if (item.sold.unit === 'each' || item.sold.unit === 'head') return fraction(packs);
  if (item.name === 'garlic') return `${Math.round(total / 5)} cloves`;
  if (item.sold.unit === 'bunch') return `about ${fraction(packs)}`;
  if (item.aisle === 'meat') return null;
  return metricText(total, false);
}

/**
 * Adds up every chosen dinner into 1 list. `all` is the whole plan: dinners
 * that aren't shopped for, like Tuesday's, left the open pieces that are used
 * before anything is bought.
 */
export function buildList(o: {
  plans: PlanRecord[];
  all?: PlanRecord[];
  book: Cookbook;
  servings: number;
  pantry: PantryRecord[];
  items: ItemRecord[];
}): Need[] {
  const piles = new Map<string, Pile>();
  const add = (l: Map<string, number>, a: Amount, f: number) => {
    const n = (a.max ?? a.qty) * f;
    const dim = dimension(a.unit);
    const key = dim === 'volume' ? 'ml' : dim === 'mass' ? 'g' : (a.unit ?? '');
    const per = dim === 'volume' ? ML[a.unit!]! : dim === 'mass' ? GRAMS[a.unit!]! : 1;
    l.set(key, (l.get(key) ?? 0) + n * per);
  };
  const plans = [...o.plans].sort((a, b) => a.date.localeCompare(b.date));
  for (const p of plans)
    for (const recipeId of p.recipeIds) {
      const recipe = o.book.get(recipeId);
      if (!recipe) continue;
      const factor = people(p, o.servings) / recipe.servings;
      for (const i of recipe.ingredients) {
        if (i.heading || i.optional || i.known === 'water') continue;
        const known = i.known ? catalogByName.get(i.known)! : null;
        // 4 egg yolks are 4 eggs in the store.
        const shop = known?.name === 'egg yolk' ? catalogByName.get('egg')! : known;
        const name = shop?.name ?? i.item.toLowerCase();
        const pile: Pile = piles.get(name) ?? { name, known: shop, aisle: shop?.aisle ?? aisleOf(i), grams: 0, loose: new Map(), bare: false, for: [] };
        piles.set(name, pile);
        const g = grams(i);
        if (known?.name === 'egg yolk' && i.amount) pile.grams += i.amount.qty * factor * 50;
        else if (g) pile.grams += g * factor;
        else if (i.amount) add(pile.loose, i.amount, factor);
        else pile.bare = true;
        if (!pile.for.some((f) => f.date === p.date && f.recipeId === recipeId))
          pile.for.push({ date: p.date, recipeId, title: recipe.title });
      }
    }

  const chosen = new Set(plans.map((p) => p.id));
  const whole = o.all ?? plans;
  const gone = goneFrom(o.items);
  const pieces = openPieces(whole, o.book, o.servings, gone);
  const lastOf = (t: { left: number; date: Day }) => ({ after: t.left, last: t.date });
  /** What dinners on the list take from packs that other dinners opened. */
  const taken = (from: OpenPiece[], name: string) =>
    from.flatMap((piece) => {
      if (piece.name !== name || chosen.has(piece.openedIn)) return [];
      const at = piece.takenBy.findIndex((t) => chosen.has(t.planId));
      if (at < 0) return [];
      return [{ piece, left: piece.takenBy[at - 1]?.left ?? piece.first, first: piece.takenBy[at]!.date, ...lastOf(piece.takenBy.filter((t) => chosen.has(t.planId)).at(-1)!), grams: piece.takenBy.filter((t) => chosen.has(t.planId)).reduce((n, t) => n + t.grams, 0) }];
    });
  /** Spinach opened on Monday is no help next Sunday, so a second bag is needed. */
  const spoiled = (name: string) => {
    const own = pieces.filter((p) => p.name === name && chosen.has(p.openedIn));
    return own.slice(0, -1).reduce((n, p) => n + (p.closedOn ? 0 : p.left * p.item.sold.grams), 0);
  };
  /** "Parsley, for serving" has no amount, but an open bunch will do. */
  const forGarnish = (pile: Pile) => {
    const found = pile.for.map((f) => pieces.find((p) => p.name === pile.name && !chosen.has(p.openedIn) && p.openedOn <= f.date && goodOn(p, f.date, gone) && (!p.closedOn || p.closedOn > f.date)));
    return found.every(Boolean) ? [...new Set(found as OpenPiece[])].map((piece) => ({ piece, left: piece.left, after: piece.left, first: pile.for[0]!.date, last: pile.for.at(-1)!.date, grams: 0 })) : [];
  };

  // The pieces these dinners would have used if nobody had said they're gone.
  const thought = gone.size ? openPieces(whole, o.book, o.servings).filter((p) => gone.has(p.key) && !chosen.has(p.openedIn)) : [];

  const always = new Set(o.pantry.filter((x) => !x.deleted && x.always).map((x) => x.name.toLowerCase()));
  const ticks = new Map(o.items.filter((i) => !i.deleted && !i.manual).map((i) => [i.id, i]));
  return [...piles.values()].map((pile) => {
    const id = `need:${pile.name}`.slice(0, 80);
    const tick = ticks.get(id);
    const parts: string[] = [];
    let name = pile.name;
    let uses: string | null = null;
    const pantry = always.has(pile.name.toLowerCase());
    const garnish = !pile.grams && !pile.loose.size;
    const fridge = pantry || !pile.known ? [] : garnish ? forGarnish(pile) : taken(pieces, pile.name);
    const missing = pile.grams - fridge.reduce((n, f) => n + f.grams, 0);
    const enough = fridge.length > 0 && (garnish || missing <= 0.045 * pile.known!.sold.grams);
    if (pile.grams && pile.known && !enough) {
      const b = buying(pile.known, missing + spoiled(pile.name));
      parts.push(b.buy);
      name = b.name;
      uses = usesText(pile.known, pile.grams);
    } else if (pile.known && enough) name = buying(pile.known, pile.known.sold.grams).name;
    for (const [unit, n] of pile.loose) {
      if (unit === 'g') {
        const w = usMass(n);
        parts.push(`${fraction(w.qty)} ${unitText(w.unit, w.qty)} (${metricText(n, false)})`);
      } else if (unit === 'ml') {
        const v = usVolume(n);
        parts.push(`${fraction(v.qty)} ${unitText(v.unit, v.qty)}`);
      } else parts.push(unit ? `${fraction(n)} ${unitText(unit, n)}` : fraction(n));
    }
    return {
      id,
      name,
      aisle: pile.aisle,
      buy: parts.join(' and '),
      uses,
      for: pile.for,
      pantry,
      fridge: fridge.map(({ piece, left, after, first, last }) => ({ piece, left, after, first, last })),
      covered: enough && !pile.loose.size,
      putBack: thought.filter((p) => p.name === pile.name && pile.for.some((f) => f.date >= gone.get(p.key)! && goodOn(p, f.date) && (!p.closedOn || p.closedOn >= f.date))).map((p) => p.key),
      done: Boolean(tick?.done && pile.for.every((f) => tick.dates.includes(f.date)))
    };
  });
}

/** Aisles in the order of your own store, with the lines inside them. */
export function byAisle<T extends { aisle: AisleId; name: string }>(lines: T[], order: readonly AisleId[]): { aisle: AisleId; lines: T[] }[] {
  const all = [...order, ...lines.map((l) => l.aisle).filter((a) => !order.includes(a))];
  return [...new Set(all)]
    .map((aisle) => ({ aisle, lines: lines.filter((l) => l.aisle === aisle).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((g) => g.lines.length);
}

export const dinners = (n: Need) => new Set(n.for.map((f) => f.date)).size;
/** "green cabbage, from Tuesday": what stays off the list, and why. */
export const fridgeLine = (n: Need, from: (day: Day) => string) => `${n.name}, from ${[...new Set(n.fridge.map((f) => from(f.piece.openedOn)))].join(' and ')}`;
export const needLine = (n: Need) => `${n.buy ? `${n.buy} ` : ''}${n.name}${dinners(n) > 1 ? `, for ${dinners(n)} dinners` : ''}`;
