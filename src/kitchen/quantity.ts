import type { Units } from '~/weeknight.config';

export type VolumeUnit =
  'tsp' | 'tbsp' | 'cup' | 'floz' | 'pint' | 'quart' | 'gallon' | 'ml' | 'l';
export type MassUnit = 'g' | 'kg' | 'oz' | 'lb';
export type CountUnit = string;

export const ML: Record<string, number> = {
  tsp: 4.929,
  tbsp: 14.787,
  cup: 236.6,
  floz: 29.57,
  pint: 473.2,
  quart: 946.4,
  gallon: 3785,
  ml: 1,
  l: 1000
};
export const GRAMS: Record<string, number> = {
  g: 1,
  kg: 1000,
  oz: 28.35,
  lb: 453.6
};

const ALIASES: Record<string, string> = {};
const alias = (unit: string, words: string) =>
  words.split(' ').forEach((w) => (ALIASES[w] = unit));
alias('tsp', 'tsp tsps teaspoon teaspoons');
alias('tbsp', 'tbsp tbsps tbs tablespoon tablespoons');
alias('cup', 'cup cups');
alias('pint', 'pint pints pt');
alias('quart', 'quart quarts qt qts');
alias('gallon', 'gallon gallons gal');
alias('ml', 'ml milliliter milliliters millilitre millilitres');
alias('l', 'l liter liters litre litres');
alias('g', 'g gram grams gr');
alias('kg', 'kg kilo kilos kilogram kilograms');
alias('oz', 'oz ounce ounces');
alias('lb', 'lb lbs pound pounds');
alias('clove', 'clove cloves');
alias('bunch', 'bunch bunches');
alias('sprig', 'sprig sprigs');
alias('stalk', 'stalk stalks rib ribs');
alias('head', 'head heads');
alias('can', 'can cans tin tins');
alias('jar', 'jar jars');
alias('package', 'package packages packet packets pkg pack packs');
alias('bag', 'bag bags');
alias('box', 'box boxes');
alias('bottle', 'bottle bottles');
alias('carton', 'carton cartons');
alias('tub', 'tub tubs container containers');
alias('slice', 'slice slices');
alias('piece', 'piece pieces');
alias('fillet', 'fillet fillets');
alias('leaf', 'leaf leaves');
alias('handful', 'handful handfuls');
alias('pinch', 'pinch pinches');
alias('dash', 'dash dashes');
alias('knob', 'knob knobs');
alias('stick', 'stick sticks');
alias('sheet', 'sheet sheets');
alias('strip', 'strip strips');
alias('loaf', 'loaf loaves');
alias('inch', 'inch inches');
alias('ear', 'ear ears');

export const CONTAINERS = new Set([
  'can',
  'jar',
  'package',
  'bag',
  'box',
  'bottle',
  'carton',
  'tub'
]);

export function readUnit(word: string): string | null {
  // "T" and "t" are the only units where case carries meaning.
  if (word === 'T') return 'tbsp';
  if (word === 't') return 'tsp';
  const w = word.toLowerCase().replace(/\.$/, '');
  return Object.hasOwn(ALIASES, w) ? ALIASES[w]! : null;
}

const VULGAR: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8'
};

/** Turns "1½" into "1 1/2", and every kind of dash and slash into a plain one. */
export function plainNumbers(text: string): string {
  return text
    .replace(/(\d)?\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, d, f) =>
      d ? `${d} ${VULGAR[f]}` : VULGAR[f]!
    )
    .replace(/[⁄∕]/g, '/')
    .replace(/[–—−]/g, '-')
    .replace(/\u00a0/g, ' ');
}

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|\.\d+)`;
export const NUMBER_SOURCE = NUM;

export function readNumber(text: string): number {
  const t = text.trim().replace(',', '.');
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (mixed) return +mixed[1]! + +mixed[2]! / +mixed[3]!;
  const frac = /^(\d+)\/(\d+)$/.exec(t);
  if (frac) return +frac[1]! / +frac[2]!;
  return Number(t);
}

const NICE: [number, string][] = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [3 / 8, '⅜'],
  [1 / 2, '½'],
  [5 / 8, '⅝'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [7 / 8, '⅞'],
  [1, '']
];

/** 1.5 becomes "1½". Numbers from 10 up lose fractions smaller than a half. */
export function fraction(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 10) {
    const half = Math.round(n * 2) / 2;
    return Number.isInteger(half) ? String(half) : `${Math.floor(half)}½`;
  }
  let whole = Math.floor(n);
  const rest = n - whole;
  let best = NICE[0]!;
  for (const c of NICE)
    if (Math.abs(c[0] - rest) < Math.abs(best[0] - rest)) best = c;
  if (best[0] === 1) whole += 1;
  if (whole === 0 && best[1] === '') return '⅛';
  return `${whole || ''}${best[1]}`;
}

export function roundMetric(n: number): number {
  if (n < 5) return Math.max(0.5, Math.round(n * 2) / 2);
  if (n < 20) return Math.round(n);
  if (n < 100) return Math.round(n / 5) * 5;
  if (n < 1000) return Math.round(n / 10) * 10;
  return Math.round(n / 50) * 50;
}

export function metricText(amount: number, liquid: boolean): string {
  if (amount >= 1000) {
    const big = Math.round(amount / 50) / 20;
    return `${big} ${liquid ? 'L' : 'kg'}`;
  }
  return `${roundMetric(amount)} ${liquid ? 'ml' : 'g'}`;
}

/** Milliliters in the US measure a cook would reach for. */
export function usVolume(ml: number): { qty: number; unit: string } {
  if (ml < ML.tbsp! * 0.95) return { qty: ml / ML.tsp!, unit: 'tsp' };
  if (ml < ML.cup! * 0.245) return { qty: ml / ML.tbsp!, unit: 'tbsp' };
  if (ml < ML.quart! * 2) return { qty: ml / ML.cup!, unit: 'cup' };
  return { qty: ml / ML.quart!, unit: 'quart' };
}

export function usMass(g: number): { qty: number; unit: string } {
  return g < GRAMS.lb! * 0.97
    ? { qty: g / GRAMS.oz!, unit: 'oz' }
    : { qty: g / GRAMS.lb!, unit: 'lb' };
}

const SAME = new Set(['tsp', 'tbsp', 'oz', 'lb', 'g', 'kg', 'ml', 'l', 'floz']);
export function unitText(unit: string, qty: number): string {
  if (unit === 'floz') return 'fl oz';
  if (unit === 'l') return 'L';
  if (SAME.has(unit) || qty <= 1) return unit;
  if (unit === 'leaf' || unit === 'loaf') return `${unit.slice(0, -1)}ves`;
  return /(ch|x|sh)$/.test(unit) ? `${unit}es` : `${unit}s`;
}

export function dimension(unit: string | null): 'volume' | 'mass' | 'count' {
  if (unit && unit in ML) return 'volume';
  if (unit && unit in GRAMS) return 'mass';
  return 'count';
}

export function lead(units: Units, us: string, metric: string | null) {
  if (!metric) return { main: us, side: null };
  return units === 'metric'
    ? { main: metric, side: us }
    : { main: us, side: metric };
}
