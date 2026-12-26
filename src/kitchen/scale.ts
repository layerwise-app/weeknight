import type { Units } from '~/weeknight.config';
import { parseIngredient, scaleIngredient } from './ingredient';
import type { PotSize, Recipe, Step } from './recipe';

const QUARTS = [1, 2, 3, 4, 5, 6, 8, 12];
const SKILLETS = [8, 10, 12];
const ROUNDS = [6, 7, 8, 9, 10, 11, 12];
const DISHES: [number, number][] = [
  [8, 8],
  [9, 9],
  [9, 13],
  [11, 15]
];

export type ScaledPot = { size: PotSize; count: number; changed: boolean };

/** The pot you need for more or fewer people. Never smaller than makes sense. */
export function scalePot(step: Pick<Step, 'size' | 'kind'>, factor: number): ScaledPot | null {
  const s = step.size;
  if (!s) return null;
  if (Math.abs(factor - 1) < 0.01) return { size: s, count: 1, changed: false };
  if (s.kind === 'quarts') {
    const need = s.n * factor;
    const n = QUARTS.find((q) => q >= need * 0.95);
    const count = n ? 1 : Math.ceil(need / 12);
    const size = { kind: 'quarts' as const, n: n ?? 12 };
    return { size, count, changed: count > 1 || size.n !== s.n };
  }
  if (s.kind === 'inches') {
    const sizes = step.kind === 'oven' ? ROUNDS : SKILLETS;
    const need = s.n * Math.sqrt(factor);
    const top = sizes.at(-1)!;
    const n = sizes.find((q) => q >= need * 0.95);
    const count = n ? 1 : Math.ceil((need * need) / (top * top) - 0.1);
    const size = { kind: 'inches' as const, n: n ?? (count > 1 ? s.n : top) };
    return { size, count: Math.max(1, count), changed: count > 1 || size.n !== s.n };
  }
  const area = s.w * s.l * factor;
  const d = DISHES.find(([w, l]) => w * l >= area * 0.93);
  if (d) return { size: { kind: 'dish', w: d[0], l: d[1] }, count: 1, changed: d[0] !== s.w || d[1] !== s.l };
  return { size: s, count: Math.ceil(factor - 0.1), changed: true };
}

/**
 * How long a step takes at a different size. Chopping grows a little slower
 * than the pile. Steps marked "by size" grow with the food. A pan that is full
 * needs another round. A simmer is a simmer.
 */
export function stepMinutes(step: Step, factor: number): number {
  if (Math.abs(factor - 1) < 0.01) return step.minutes;
  let m = step.minutes;
  if (step.kind === 'hands') m *= factor ** 0.7;
  else if (step.bySize) m *= factor ** 0.45;
  if (step.kind === 'heat' && step.hands) {
    const pot = scalePot(step, factor);
    if (pot && step.size?.kind === 'inches' && pot.count > 1) m *= pot.count;
  }
  return Math.max(1, Math.round(m));
}

export function scaleRecipe(recipe: Recipe, servings: number): { factor: number; steps: Step[] } {
  const factor = servings / recipe.servings;
  return {
    factor,
    steps: recipe.steps.map((s) => ({
      ...s,
      minutes: stepMinutes(s, factor),
      size: scalePot(s, factor)?.size ?? s.size
    }))
  };
}

const isBaking = (r: Recipe) =>
  r.tags.some((t) => ['baking', 'bread', 'dessert'].includes(t)) &&
  r.steps.some((s) => s.kind === 'oven');

/** What to know before cooking a different amount. */
export function scaleAdvice(recipe: Recipe, servings: number): string[] {
  const factor = servings / recipe.servings;
  if (Math.abs(factor - 1) < 0.01) return [];
  const out: string[] = [];
  for (const i of recipe.ingredients) {
    const a = scaleIngredient(i, factor).advice;
    if (a) out.push(`${i.item[0]!.toUpperCase()}${i.item.slice(1)}: ${a}`);
  }
  const seen = new Set<string>();
  for (const s of recipe.steps) {
    const pot = scalePot(s, factor);
    if (!pot?.changed || seen.has(s.lane)) continue;
    seen.add(s.lane);
    const size =
      pot.size.kind === 'quarts'
        ? `${pot.size.n} qt`
        : pot.size.kind === 'inches'
          ? `${pot.size.n} in`
          : `${pot.size.w} × ${pot.size.l} in`;
    const many =
      pot.count > 1
        ? s.kind === 'heat' && s.size?.kind === 'inches'
          ? `, in ${pot.count} rounds`
          : `, and ${pot.count} of them`
        : '';
    out.push(
      s.kind === 'oven'
        ? `Pan size: use ${size}${many}. In the old pan the ${factor > 1 ? 'middle stays raw while the edges burn' : 'food spreads thin and dries out'}.`
        : `${s.lane}: ${size}${many}.`
    );
  }
  if (isBaking(recipe))
    out.push(
      'Baking doesn’t scale in a straight line. Keep the oven temperature, start checking 10 minutes early, and go by the look, not the clock.'
    );
  return out;
}

export type TextPart = { text: string; amount: boolean };

/** Fills in the amounts written in braces, like "Add {2 tbsp olive oil}". */
export function stepParts(text: string, factor: number, units: Units): TextPart[] {
  return text
    .split(/(\{[^{}]+\})/)
    .filter(Boolean)
    .map((part) => {
      if (!part.startsWith('{')) return { text: part, amount: false };
      const i = parseIngredient(part.slice(1, -1));
      const s = scaleIngredient(i, factor, units);
      // Inside a sentence "all the onions" needs no number.
      if (!s.main) return { text: i.raw, amount: true };
      return { text: `${s.main} ${i.known || !i.question ? i.item : ''}`.trim(), amount: true };
    });
}

/** Ingredients a step mentions without an amount, for recipes from elsewhere. */
export function mentioned(recipe: Recipe, step: Step) {
  if (step.text.includes('{')) return [];
  const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z ]/g, ' ')} `;
  const used = (s: Step, name: string) =>
    words(s.text).includes(` ${name} `) || words(s.text).includes(` ${name}s `);
  return recipe.ingredients.filter((i) => {
    if (i.heading || !i.amount) return false;
    const last = words(i.item).trim().split(/\s+/).at(-1)!.replace(/s$/, '');
    if (last.length < 3 || !used(step, last)) return false;
    return !recipe.steps.some((s) => s.n < step.n && used(s, last));
  });
}
