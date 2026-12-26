import { config } from '~/weeknight.config';
import { lookUp } from './catalog';
import { parseIngredient, type Ingredient } from './ingredient';
import { plainNumbers, readNumber } from './quantity';

export type LaneKind = 'hands' | 'heat' | 'oven' | 'rest';
export type PotSize =
  | { kind: 'quarts'; n: number }
  | { kind: 'inches'; n: number }
  | { kind: 'dish'; w: number; l: number };

export type Step = {
  n: number;
  line: number;
  lane: string;
  kind: LaneKind;
  size: PotSize | null;
  /** Degrees Fahrenheit, for the oven. */
  temp: number | null;
  minutes: number;
  /** True when it needs the cook; false when it gets on by itself. */
  hands: boolean;
  meanwhile: boolean;
  after: number[] | null;
  /** The time grows with the amount of food. */
  bySize: boolean;
  text: string;
  /** What we worked out because the text didn't say. */
  guessed: ('time' | 'pot')[];
};

export type Problem = { line: number; text: string; why: string };
export type Line<T> = T & { line: number };

export type Recipe = {
  title: string;
  servings: number;
  makes: string | null;
  tags: string[];
  photo: string | null;
  note: string | null;
  source: { name: string; url: string | null } | null;
  ingredients: Line<Ingredient>[];
  steps: Step[];
  problems: Problem[];
};

const INGREDIENTS = /^(?:#+\s*)?(?:ingredients?|you(?:’|')?ll need|what you need)\s*:?$/i;
const STEPS = /^(?:#+\s*)?(?:steps?|methods?|directions?|instructions?|preparation|how to make it)\s*:?$/i;
const NOTES = /^(?:#+\s*)?(?:notes?|tips?)\s*:?$/i;
const META =
  /^(serves|servings|yield|makes|tags|photo|note|source|title|prep time|cook time|total time)\s*(?::|\s(?=\d))\s*(.*)$/i;

export function readMinutes(text: string): number | null {
  const t = plainNumbers(text).toLowerCase();
  const N = String.raw`(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)`;
  const re = new RegExp(
    `(?:${N}\\s*(?:-|to)\\s*)?${N}\\s*-?\\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|days?)\\b`,
    'g'
  );
  let total = 0;
  let lastEnd = -1;
  for (const m of t.matchAll(re)) {
    // "1 h 10 min" is 1 time. "3 minutes, then 5 minutes" is 2; add them all.
    if (lastEnd >= 0 && m.index - lastEnd > 60) break;
    const n = readNumber(m[2]!);
    const u = m[3]!;
    total += u[0] === 'h' ? n * 60 : u[0] === 'd' ? n * 1440 : u[0] === 's' ? n / 60 : n;
    lastEnd = m.index + m[0].length;
  }
  return total ? Math.max(1, Math.round(total)) : null;
}

export function laneKind(name: string): LaneKind {
  if (/oven|broiler/i.test(name)) return 'oven';
  if (/^(hands?|board|cutting board|bowl|counter ?top|blender|table)$/i.test(name)) return 'hands';
  if (/^(rest|resting|counter|fridge|freezer|cooling|rack|rise|rising|marinade)\b/i.test(name)) return 'rest';
  return 'heat';
}

function readSize(text: string): { size: PotSize | null; rest: string } {
  let m = /\b(\d+)\s*[x×]\s*(\d+)(?:\s*-?\s*(?:in|inch|inches|"))?\b/i.exec(text);
  if (m)
    return { size: { kind: 'dish', w: +m[1]!, l: +m[2]! }, rest: text.replace(m[0], '') };
  m = /\b(\d+(?:\.\d+)?)\s*-?\s*(qt|quarts?|in|inch|inches)\b/i.exec(text);
  if (m)
    return {
      size: { kind: /^q/i.test(m[2]!) ? 'quarts' : 'inches', n: +m[1]! },
      rest: text.replace(m[0], '')
    };
  return { size: null, rest: text };
}

const tidy = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
};

function fahrenheit(text: string): number | null {
  const m = /(\d{2,3})\s*(?:°|º|degrees?)?\s*(F|C)?(?![a-z\d])/i.exec(
    text.replace(/\s*\((?:\d+\s*°?\s*C)\)/i, '')
  );
  if (!m) return null;
  const n = +m[1]!;
  if (m[2]?.toUpperCase() === 'C') return Math.round((n * 9) / 5 / 5) * 5 + 30;
  return n >= 170 && n <= 550 ? n : null;
}

export function parseStep(raw: string, n: number, line: number): Step {
  let text = raw.trim().replace(/^(?:step\s*)?\d{1,2}\s*[.):]\s+/i, '').replace(/^[-*•]\s+/, '');
  const step: Step = {
    n,
    line,
    lane: 'Hands',
    kind: 'hands',
    size: null,
    temp: null,
    minutes: 0,
    hands: true,
    meanwhile: false,
    after: null,
    bySize: false,
    text: '',
    guessed: []
  };
  const head = /^\[([^\]]*)\]\s*/.exec(text);
  let hands: boolean | null = null;
  let lane: string | null = null;
  if (head) {
    text = text.slice(head[0].length);
    for (const part of head[1]!.split(/[,|]/).map((p) => p.trim()).filter(Boolean)) {
      const after = /^after\s+(.+)$/i.exec(part);
      if (after) step.after = (after[1]!.match(/\d+/g) ?? []).map(Number).filter((k) => k < n);
      else if (/^meanwhile$/i.test(part)) step.meanwhile = true;
      else if (/^by size$/i.test(part)) step.bySize = true;
      else if (/^(alone|by itself|unattended)$/i.test(part)) hands = false;
      else if (/^(hands|hands-on|you)$/i.test(part) && lane) hands = true;
      else if (/^[\d./½¼¾\s-]+(?:to\s*[\d.]+\s*)?(h|hrs?|hours?|m|mins?|minutes?|s|secs?|days?)\b/i.test(part))
        step.minutes = readMinutes(part) ?? 0;
      else {
        const sized = readSize(part);
        step.size = sized.size;
        const kind = laneKind(part);
        if (kind === 'oven') step.temp = fahrenheit(sized.rest);
        lane = tidy(
          sized.rest.replace(/\b\d{2,3}\s*°?\s*[FC]?\b/i, '').replace(/[°]/g, '')
        );
        step.kind = kind;
      }
    }
  }
  step.text = text.trim();
  const t = step.text;
  if (/^(meanwhile|while\b|in the meantime|at the same time)/i.test(t)) step.meanwhile = true;

  if (!lane) {
    step.guessed.push('pot');
    const temp = /\b(oven|bake|roast|broil|preheat)/i.test(t) ? fahrenheit(t) : null;
    if (/\b(bake|roast|broil|preheat|oven)\b/i.test(t) && !/remove from the oven|out of the oven/i.test(t)) {
      lane = 'Oven';
      step.temp = temp ?? 375;
    } else if (/\b(rest|chill|refrigerate|cool|rise|marinate|soak|stand|freeze)\b/i.test(t) && readMinutes(t)) lane = 'Rest';
    else if (/\brice\b/i.test(t) && /\b(simmer|boil|cook|cover)\b/i.test(t)) lane = 'Rice pot';
    else if (/\b(skillet|frying pan|sauté|saute|fry|sear|brown|pan)\b/i.test(t)) lane = 'Pan';
    else if (/\b(simmer|boil|pot|saucepan|stockpot|dutch oven|soup)\b/i.test(t)) lane = 'Pot';
    else lane = 'Hands';
    step.kind = laneKind(lane);
  }
  step.lane = /^(board|cutting board|bowl)$/i.test(lane) ? 'Hands' : lane;
  if (!step.minutes) {
    step.guessed.push('time');
    step.minutes = readMinutes(t) ?? (step.kind === 'oven' ? 30 : step.kind === 'heat' ? 8 : 5);
  }
  step.hands =
    hands ??
    (step.kind === 'hands' ||
      (step.kind === 'heat' &&
        !(head ? /\balone\b/i : /\b(simmer|boil|cover|bring|braise|steam)\b/i).test(head ? head[1]! : t)));
  return step;
}

const looksLikeIngredient = (line: string) => {
  const t = plainNumbers(line).replace(/^\s*[-*•]\s*/, '');
  if (t.length > 110 || /[.!?]$/.test(t)) return false;
  if (/^(?:\d|\.\d|an?\s|half\s|one\s|two\s|three\s|juice of|zest|pinch)/i.test(t))
    return !/^\d{1,2}[.)]\s/.test(t);
  return t.length < 48 && Boolean(lookUp(t));
};

export function parseRecipe(text: string): Recipe {
  const out: Recipe = {
    title: '',
    servings: config.defaults.servings,
    makes: null,
    tags: [],
    photo: null,
    note: null,
    source: null,
    ingredients: [],
    steps: [],
    problems: []
  };
  type Section = 'top' | 'ingredients' | 'steps' | 'notes';
  let section: Section = 'top';
  let named = false;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const notes: string[] = [];
  let sawServings = false;

  const addStep = (raw: string, line: number) => {
    const step = parseStep(raw, out.steps.length + 1, line);
    if (!step.text) {
      out.problems.push({ line, text: raw, why: 'This step has a pot and a time but no words.' });
      step.text = raw;
    }
    out.steps.push(step);
  };
  const addIngredient = (raw: string, line: number) => {
    const i = { ...parseIngredient(raw), line };
    out.ingredients.push(i);
    if (i.question) out.problems.push({ line, text: raw.trim(), why: i.question });
  };

  lines.forEach((full, line) => {
    const raw = full.trim();
    if (!raw) return;
    if (INGREDIENTS.test(raw)) return void ((section = 'ingredients'), (named = true));
    if (STEPS.test(raw)) return void ((section = 'steps'), (named = true));
    if (NOTES.test(raw)) return void ((section = 'notes'), (named = true));

    const meta = section === 'top' || /^(serves|servings|yield|makes)\b/i.test(raw) ? META.exec(raw) : null;
    if (meta && (out.title || /^title$/i.test(meta[1]!))) {
      const value = meta[2]!.trim();
      switch (meta[1]!.toLowerCase()) {
        case 'title':
          out.title = value;
          return;
        case 'serves':
        case 'servings':
        case 'yield':
        case 'makes': {
          const n = /\d+/.exec(value);
          if (/makes|yield/i.test(meta[1]!) && !/serving|people/i.test(value)) out.makes = value;
          if (n && (!sawServings || /serv/i.test(meta[1]!)))
            if (!out.makes || /serv/i.test(meta[1]!)) {
              out.servings = Math.min(50, Math.max(1, +n[0]));
              sawServings = true;
            }
          if (!n && !out.makes)
            out.problems.push({ line, text: raw, why: `No number of people here, so we used ${out.servings}.` });
          return;
        }
        case 'tags':
          out.tags = value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
          return;
        case 'photo':
          out.photo = value || null;
          return;
        case 'note':
          out.note = value || null;
          return;
        case 'source': {
          const url = /https:\/\/\S+/.exec(value)?.[0] ?? null;
          out.source = { name: value.replace(url ?? '', '').replace(/[\s,–-]+$/, '').trim() || new URL(url ?? 'https://unknown.example').hostname, url };
          return;
        }
        default:
          return; // Times are worked out from the steps.
      }
    }
    if (!out.title) {
      out.title = raw.replace(/^#+\s*/, '').slice(0, 140);
      return;
    }
    if (section === 'notes') return void notes.push(raw);
    if (section === 'ingredients') {
      // Pasted recipes often skip the word "Method".
      if (raw.length > 120 || (/^\d{1,2}[.)]\s+[A-Z]/.test(raw) && /[.!]$/.test(raw))) {
        section = 'steps';
        addStep(raw, line);
      } else addIngredient(raw, line);
      return;
    }
    if (section === 'steps') return addStep(raw, line);
    if (raw.startsWith('[')) return void ((section = 'steps'), addStep(raw, line));
    if (looksLikeIngredient(raw) || (raw.endsWith(':') && raw.length < 50)) return addIngredient(raw, line);
    if (/^(?:step\s*)?\d{1,2}[.):]\s/i.test(raw) || (out.ingredients.length && raw.length > 25))
      return addStep(raw, line);
    if (!named && !out.ingredients.length && !out.note && raw.length < 400) {
      out.note = raw;
      return;
    }
    out.problems.push({ line, text: raw, why: 'We couldn’t place this line, so it’s kept in the text but not used.' });
  });

  if (notes.length) out.note = [out.note, ...notes].filter(Boolean).join(' ');
  if (!out.title) out.title = 'Untitled recipe';
  return out;
}

/** Changes 1 line of a recipe's text and leaves every other line alone. */
export function replaceLine(text: string, line: number, next: string | null): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (next === null) lines.splice(line, 1);
  else lines[line] = next;
  return lines.join('\n');
}

export function sizeText(size: PotSize | null): string {
  if (!size) return '';
  if (size.kind === 'quarts') return `${size.n} qt (${Math.round(size.n * 0.946 * 2) / 2} L)`;
  if (size.kind === 'inches') return `${size.n} in (${Math.round(size.n * 2.54)} cm)`;
  return `${size.w} × ${size.l} in (${Math.round(size.w * 2.54)} × ${Math.round(size.l * 2.54)} cm)`;
}

export const celsius = (f: number) => Math.round(((f - 32) * 5) / 9 / 5) * 5;

export function duration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 90) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** Writes the bracket at the start of a step, so an edited step stays plain text. */
export function stepLine(s: Omit<Step, 'n' | 'line' | 'guessed'>): string {
  const size =
    s.size?.kind === 'quarts'
      ? ` ${s.size.n} qt`
      : s.size?.kind === 'inches'
        ? ` ${s.size.n} in`
        : s.size
          ? ` ${s.size.w}x${s.size.l} in`
          : '';
  const parts = [
    `${s.lane}${size}${s.kind === 'oven' && s.temp ? ` ${s.temp} F` : ''}`,
    `${s.minutes} min`
  ];
  if (s.kind !== 'hands') parts.push(s.hands ? 'hands' : 'alone');
  if (s.meanwhile) parts.push('meanwhile');
  if (s.after?.length) parts.push(`after ${s.after.join(' and ')}`);
  if (s.bySize) parts.push('by size');
  return `[${parts.join(', ')}] ${s.text}`;
}
