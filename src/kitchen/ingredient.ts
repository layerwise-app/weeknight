import type { AisleId, Units } from '~/weeknight.config';
import { catalogByName, lookUp, lookUpAsSold, type CatalogItem } from './catalog';
import {
  CONTAINERS,
  GRAMS,
  ML,
  NUMBER_SOURCE as N,
  dimension,
  fraction,
  metricText,
  plainNumbers,
  readNumber,
  readUnit,
  unitText,
  usMass,
  usVolume
} from './quantity';

export type Amount = { qty: number; max: number | null; unit: string | null };

export type Ingredient = {
  raw: string;
  /** A heading inside the list, like "For the sauce". */
  heading: boolean;
  amount: Amount | null;
  /** The other measure when the line gives 2, like "200 g (7 oz)". */
  alt: Amount | null;
  /** The size printed on a can or package, like 14 oz. */
  pack: Amount | null;
  /** "1 cup plus 2 tbsp" keeps the second part here. */
  plus: Amount | null;
  item: string;
  prep: string;
  known: string | null;
  /** For something we don't know by name, but whose package gives it away. */
  aisle: AisleId | null;
  divided: boolean;
  optional: boolean;
  /** Salt, or anything "to taste" or "for serving": no amount needed. */
  toTaste: boolean;
  /** Why the line needs a look. The line itself is always kept. */
  question: string | null;
};

const WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  half: 0.5,
  dozen: 12,
  couple: 2,
  few: 3
};

type Read = { amount: Amount; rest: string };

function readRange(text: string): Read | null {
  let m = new RegExp(
    `^(${N})\\s*(?:-|to|or)\\s*(${N})(?=[\\s(a-zA-Z]|$)\\s*-?`
  ).exec(text);
  // "1 1/2-ounce" isn't a range; "14-ounce" is a number with its unit.
  if (m && readNumber(m[2]!) > readNumber(m[1]!))
    return {
      amount: { qty: readNumber(m[1]!), max: readNumber(m[2]!), unit: null },
      rest: text.slice(m[0].length)
    };
  m = new RegExp(`^(${N})\\s*[x×]\\s*(?=\\d)`).exec(text);
  if (m)
    return {
      amount: { qty: readNumber(m[1]!), max: null, unit: null },
      rest: text.slice(m[0].length)
    };
  m = new RegExp(`^(${N})(?=[\\s(a-zA-Z-]|$)\\s*-?\\s*`).exec(text);
  if (m)
    return {
      amount: { qty: readNumber(m[1]!), max: null, unit: null },
      rest: text.slice(m[0].length)
    };
  m =
    /^(?:(half)\s+an?|(an?)\s+(half|dozen|couple(?:\s+of)?|few)|(half|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve))\s+/i.exec(
      text
    );
  if (m) {
    const word = (m[1] ?? m[3]?.split(' ')[0] ?? m[4])!.toLowerCase();
    return {
      amount: { qty: WORDS[word]!, max: null, unit: null },
      rest: text.slice(m[0].length)
    };
  }
  return null;
}

function takeUnit(text: string): { unit: string; rest: string } | null {
  if (/^(fl\.?|fluid)\s*(oz|ounces?)\b\.?/i.test(text))
    return {
      unit: 'floz',
      rest: text.replace(/^(fl\.?|fluid)\s*(oz|ounces?)\b\.?\s*/i, '')
    };
  const m = /^(?:(?:heaping|scant|level|generous|large|small|big|good)\s+)?([a-zA-Z]+)\.?(?=[\s),/;-]|$)/.exec(
    text
  );
  const unit = m && readUnit(m[1]!);
  if (!unit) return null;
  // "2 large heads" is a unit with a size; "2 large eggs" falls through.
  return { unit, rest: text.slice(m[0].length).replace(/^\s*-?\s*/, '') };
}

/** Reads "14 oz" or "400 g" and says what is left. */
function readMeasure(text: string): Read | null {
  const n = readRange(text.trim());
  if (!n) return null;
  const u = takeUnit(n.rest);
  if (!u || dimension(u.unit) === 'count') return null;
  return { amount: { ...n.amount, unit: u.unit }, rest: u.rest };
}

const clean = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.–-]+|[\s,;:–-]+$/g, '')
    .trim();

export function parseIngredient(line: string): Ingredient {
  const raw = line.trim();
  const out: Ingredient = {
    raw,
    heading: false,
    amount: null,
    alt: null,
    pack: null,
    plus: null,
    item: '',
    prep: '',
    known: null,
    aisle: null,
    divided: false,
    optional: false,
    toTaste: false,
    question: null
  };
  if (/^(#+\s*)?(for\s+(the|an?)\s.{0,60}|[^:\d]{2,50}):$/i.test(raw) || raw.startsWith('#')) {
    out.heading = true;
    out.item = clean(raw.replace(/^#+\s*/, '').replace(/:$/, ''));
    return out;
  }

  let t = plainNumbers(raw)
    .replace(/^\s*(?:[-*•▢□◦·]|\[\s?\])\s*/, '')
    .replace(/^(?:about|approximately|approx\.?|roughly|around|~|scant|heaping|generous|up to|at least)\s*/i, '')
    // "(chopped (2 cups))", as some sites write it
    .replace(/\(([^()]*)\(([^()]*)\)\s*\)/g, (_, a: string, b: string) => `(${a.trim()}, ${b})`)
    .replace(/\s+/g, ' ')
    .trim();

  out.divided = /\bdivided\b/i.test(t);
  out.optional = /\boptional\b/i.test(t);
  out.toTaste =
    /\b(to taste|as needed|for (serving|garnish|greasing|dusting|frying|the pan))\b/i.test(t);

  // "Juice of 1 lemon" and "zest and juice of 2 limes" lead with the prep.
  const of = /^((?:(?:finely )?(?:grated|chopped) )?(?:zest|juice)(?:\s+(?:and|&)\s+(?:zest|juice))?)\s+(?:of|from)\s+(.+)$/i.exec(t);
  let lead = '';
  if (of) {
    lead = of[1]!.toLowerCase();
    t = of[2]!;
  }

  const first = readRange(t);
  if (first) {
    out.amount = first.amount;
    t = first.rest;
    // "1 (14 oz) can", "2 14-ounce cans", "a 14 oz can"
    const inside = /^\(\s*([^)]+)\)\s*(.*)$/.exec(t);
    const size = readMeasure(inside ? inside[1]! : t);
    const after = size && takeUnit(inside ? inside[2]! : size.rest);
    if (size && after && CONTAINERS.has(after.unit)) {
      out.pack = size.amount;
      out.amount.unit = after.unit;
      t = after.rest;
    } else {
      const u = takeUnit(t);
      if (u && (u.rest || dimension(u.unit) !== 'count')) {
        out.amount.unit = u.unit;
        t = u.rest;
      }
    }
    // "1 cup plus 2 tablespoons"
    const more = /^(?:plus|and|\+|&)\s+/i.exec(t);
    const second = more && readMeasure(t.slice(more[0].length));
    if (second) {
      out.plus = second.amount;
      t = second.rest;
    }
    // "1 cup / 240 ml flour"
    const slash = /^\/\s*/.exec(t) && readMeasure(t.replace(/^\/\s*/, ''));
    if (slash) {
      out.alt = slash.amount;
      t = slash.rest;
    }
  }

  // The first parenthesis that is a measure is the other unit, or the size of
  // a can: "200 g (7 oz) feta", "2 cans (15 oz each) beans".
  const notes: string[] = [];
  t = t.replace(/\(([^()]*)\)/g, (whole, body: string) => {
    const m = readMeasure(body.replace(/^(?:about|approx\.?|each)\s+/i, ''));
    if (m && out.amount && !out.alt) {
      const pack = out.amount.unit && CONTAINERS.has(out.amount.unit);
      if (pack && !out.pack) out.pack = m.amount;
      else out.alt = m.amount;
      return ' ';
    }
    const note = clean(body);
    if (note && !/^(optional|divided)$/i.test(note)) notes.push(note);
    return whole ? ' ' : '';
  });

  t = t.replace(/^\s*of\s+/i, '');
  const comma = t.search(/,|;|\s-\s|\s+(?=to taste\b|as needed\b|for (?:serving|garnish|greasing|dusting|frying)\b|plus more\b)/i);
  let item = comma >= 0 ? t.slice(0, comma) : t;
  let prep = comma >= 0 ? t.slice(comma).replace(/^\s*[,;-]\s*/, '') : '';
  // "boneless, skinless chicken thighs" isn't an item with a preparation.
  if (comma >= 0 && !lookUp(item) && lookUp(prep) && /^(?:[a-z-]+)$/i.test(clean(item))) {
    const [head, ...rest] = prep.split(',');
    item = `${item}, ${head}`;
    prep = rest.join(',');
  }
  const strip = (s: string) =>
    clean(s.replace(/\b(?:divided|optional)\b/gi, '').replace(/,\s*,/g, ','));
  out.item = strip(item);
  out.prep = [lead, strip(prep), ...notes].filter(Boolean).join(', ');

  const sold = lookUpAsSold(out.item, { line: raw, unit: out.amount?.unit ?? null, packGrams: out.pack ? out.pack.qty * (GRAMS[out.pack.unit!] ?? ML[out.pack.unit!] ?? 0) : null });
  const known = sold.item;
  out.known = known?.name ?? null;
  out.aisle = sold.aisle;
  if (!out.item) {
    out.item = clean(raw) || raw;
    out.question = out.amount
      ? 'There’s an amount but no ingredient.'
      : 'This line doesn’t read as an ingredient.';
  } else if (!out.amount && !out.toTaste && !known?.pantry) {
    out.question = known
      ? 'No amount found, so the list can’t add it up.'
      : 'No amount found, and the name isn’t one we know. Kept as written.';
  }
  if (!out.amount && known?.pantry) out.toTaste = true;
  return out;
}

export function catalogItem(i: Ingredient): CatalogItem | null {
  return i.known ? (catalogByName.get(i.known) ?? null) : null;
}

/** Where in the store it is. */
export const aisleOf = (i: Ingredient): AisleId => catalogItem(i)?.aisle ?? i.aisle ?? 'other';

function measureGrams(a: Amount, item: CatalogItem | null): number | null {
  const n = a.max ?? a.qty;
  if (a.unit && a.unit in GRAMS) return n * GRAMS[a.unit]!;
  if (a.unit && a.unit in ML) {
    const ml = n * ML[a.unit]!;
    if (!item) return null;
    const own = item.grams[a.unit];
    if (own) return n * own;
    const cup =
      item.grams.cup ??
      (item.grams.tbsp ? item.grams.tbsp * 16 : null) ??
      (item.grams.tsp ? item.grams.tsp * 48 : null);
    return cup ? (ml / ML.cup!) * cup : null;
  }
  if (!item) return null;
  if (a.unit === 'pinch' || a.unit === 'dash') return n * 0.4;
  const each = a.unit ? item.grams[a.unit] : item.grams.each;
  if (each) return n * each;
  if (a.unit === item.sold.unit) return n * item.sold.grams;
  return null;
}

/** What the line weighs, when we know enough to say. */
export function grams(i: Ingredient): number | null {
  const item = catalogItem(i);
  if (!i.amount) return null;
  if (i.pack) {
    const one = measureGrams(i.pack, item);
    if (one) return one * (i.amount.max ?? i.amount.qty);
  }
  const main = measureGrams(i.amount, item);
  const alt = i.alt ? measureGrams(i.alt, item) : null;
  const base = i.alt && dimension(i.alt.unit) === 'mass' ? alt : (main ?? alt);
  const plus = i.plus ? measureGrams(i.plus, item) : 0;
  return base === null ? null : base + (plus ?? 0);
}

export type Scaled = {
  main: string;
  /** The other system: metric beside US, or US beside metric. */
  side: string | null;
  item: string;
  prep: string;
  /** Honest advice when the amount doesn't divide. */
  advice: string | null;
};

function usText(a: Amount, factor: number): string {
  let qty = a.qty * factor;
  let max = a.max === null ? null : a.max * factor;
  let unit = a.unit;
  if (unit && unit in ML && !['ml', 'l', 'floz'].includes(unit)) {
    const v = factor === 1 ? { qty, unit } : usVolume(qty * ML[unit]!);
    const per = ML[unit]! / ML[v.unit]!;
    max = max === null ? null : max * per;
    qty = v.qty;
    unit = v.unit;
  } else if ((unit === 'oz' || unit === 'lb') && factor !== 1) {
    const v = usMass(qty * GRAMS[unit]!);
    max = max === null ? null : (max * GRAMS[unit]!) / GRAMS[v.unit]!;
    qty = v.qty;
    unit = v.unit;
  }
  const number = max ? `${fraction(qty)}–${fraction(max)}` : fraction(qty);
  return unit ? `${number} ${unitText(unit, max ?? qty)}` : number;
}

const isMetric = (u: string | null) => u !== null && ['g', 'kg', 'ml', 'l'].includes(u);

function metricOf(a: Amount, factor: number): string {
  const liquid = a.unit === 'ml' || a.unit === 'l';
  const per = a.unit === 'kg' || a.unit === 'l' ? 1000 : 1;
  const low = metricText(a.qty * per * factor, liquid);
  if (!a.max) return low;
  const high = metricText(a.max * per * factor, liquid);
  return low.split(' ')[1] === high.split(' ')[1]
    ? `${low.split(' ')[0]}–${high}`
    : `${low}–${high}`;
}

/** The line for a different number of people. */
export function scaleIngredient(i: Ingredient, factor: number, units: Units = 'us'): Scaled {
  const known = catalogItem(i);
  const base = { item: i.item, prep: i.prep, advice: null as string | null };
  if (!i.amount) return { ...base, main: '', side: null };

  let us: string | null = null;
  let metric: string | null = null;
  for (const a of [i.amount, i.alt]) {
    if (!a) continue;
    if (isMetric(a.unit)) metric ??= metricOf(a, factor);
    else us ??= usText(a, factor);
  }
  if (us && i.plus && !isMetric(i.plus.unit)) {
    const sum =
      i.amount.unit! in ML && i.plus.unit! in ML
        ? i.amount.qty * ML[i.amount.unit!]! + i.plus.qty * ML[i.plus.unit!]!
        : null;
    us =
      factor !== 1 && sum
        ? usText({ qty: sum, max: null, unit: 'ml' }, 1) && usText({ qty: sum / ML.cup!, max: null, unit: 'cup' }, factor)
        : `${us} plus ${usText(i.plus, factor)}`;
  }
  const kind = dimension(i.amount.unit);
  if (!metric && (kind !== 'count' || i.pack)) {
    const total = grams(i);
    const isLiquid = known?.liquid && kind === 'volume';
    if (isLiquid) {
      const ml = i.amount.qty * ML[i.amount.unit!]! + (i.plus ? i.plus.qty * (ML[i.plus.unit!] ?? 0) : 0);
      metric = metricOf({ qty: ml, max: i.amount.max && i.amount.max * ML[i.amount.unit!]!, unit: 'ml' }, factor);
    } else if (i.pack) {
      const one = i.pack.unit! in GRAMS ? i.pack.qty * GRAMS[i.pack.unit!]! : i.pack.qty * ML[i.pack.unit!]!;
      metric = metricText(one, i.pack.unit! in ML);
    } else if (total) {
      const share = i.amount.max ? i.amount.qty / i.amount.max : 1;
      metric = metricOf({ qty: total * share, max: i.amount.max ? total : null, unit: 'g' }, factor);
    } else if (kind === 'volume') {
      metric = metricText(i.amount.qty * ML[i.amount.unit!]! * factor, true);
    }
  }
  if (!us && metric && i.amount) {
    const per = GRAMS[i.amount.unit!] ?? ML[i.amount.unit!] ?? 1;
    const v = i.amount.unit! in GRAMS ? usMass(i.amount.qty * per * factor) : usVolume(i.amount.qty * per * factor);
    us = usText({ ...v, max: null }, 1);
  }
  if (i.pack && us) {
    const size = isMetric(i.pack.unit) ? metricOf(i.pack, 1) : usText(i.pack, 1);
    const n = i.amount.qty * factor;
    us = `${fraction(n)} ${size} ${unitText(i.amount.unit!, n)}`;
    if (isMetric(i.pack.unit)) metric = null;
  }

  // 1 egg doesn't become 0.7 eggs without a word about it.
  const n = i.amount.qty * factor;
  if (known?.name === 'egg' && !i.amount.unit && Math.abs(n - Math.round(n)) > 0.08) {
    const whole = Math.floor(n);
    const g = Math.round((n - whole) * 50);
    const tbsp = fraction(((n - whole) * 50) / 15.5);
    const up = Math.ceil(n);
    base.advice = `${whole ? `Use ${whole}, then beat 1 more and add` : 'Beat 1 egg and use'} ${tbsp} tbsp (${g} g) of it. Or use ${up} and expect a slightly softer result.`;
    us = `${whole ? `${whole} ` : ''}and part of 1`.replace(/^and /, '');
    metric = `${Math.round(n * 50)} g`;
  } else if (known?.whole && i.amount.unit === 'can' && Math.abs(n - Math.round(n)) > 0.08) {
    base.advice = `Opens ${Math.ceil(n)} ${unitText('can', Math.ceil(n))}. Freeze what’s left, or use it all and add a splash of water.`;
  }
  const [main, side] =
    units === 'metric' && metric ? [metric, us] : [us ?? metric ?? '', us ? metric : null];
  return { ...base, main, side };
}
